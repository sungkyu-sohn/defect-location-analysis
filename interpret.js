// Vercel 서버리스 함수: 솔라 프로 해석
// 환경변수: UPSTAGE_API_KEY (Vercel 프로젝트 설정에서 설정)
// 모델: solar-pro4 (Upstage 공식 문서 기준)
// API: OpenAI 호환 Chat Completions (POST /v1/chat/completions)

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).json({});
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST 메서드만 허용됩니다.' });
  }

  try {
    const body = req.body;
    if (!body || !body.summary) {
      return res.status(400).json({ error: 'summary가 필요합니다.' });
    }

    const { summary } = body;
    const apiKey = process.env.UPSTAGE_API_KEY;

    if (!apiKey) {
      return res.status(500).json({ error: '서버 설정 오류: UPSTAGE_API_KEY가 없습니다.' });
    }

    const response = await fetch('https://api.upstage.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'solar-pro4',
        messages: [
          {
            role: 'system',
            content: `당신은 반도체·디스플레이 제조 불량 위치 분석 결과를 해석하는 전문가입니다.

## 입력 데이터
사용자가 제공한 요약 데이터만 사용하세요. 새 숫자를 만들지 마세요.

## 규칙
1. 입력으로 받은 숫자만 사용하고, 새 숫자를 만들지 마세요.
2. 불량률·비율은 반드시 퍼센트로 표기한다. 입력의 0.159는 15.9%로 쓴다. 소수(0.159)로 쓰지 않는다.
3. 입력에 없는 숫자는 쓰지 않는다. 개수는 입력에 있는 개수만 쓴다.
4. 원인을 단정하지 마세요. '확인을 권장합니다' 수준으로만 쓰세요.
5. 설비 이름이나 고장 원인을 지어내지 마세요.
6. 한국어로 작성하세요.
7. 출력은 반드시 JSON 하나만 반환하세요. 다른 텍스트 없이 JSON만 반환하세요.

## 출력 형식
{
  "interpretation": "우선 확인 순서에 대한 짧은 해석 (3~5문장)",
  "request_summary": "설비팀에 보내는 점검 요청서 초안의 요약 문장 (2~4문장)"
}`,
          },
          {
            role: 'user',
            content: `다음 분석 결과를 해석해 주세요.

${JSON.stringify(summary, null, 2)}

위 데이터만 사용해서 해석해 주세요. 출력:
{
  "interpretation": "...",
  "request_summary": "..."
}`,
          },
        ],
        temperature: 0.2,
        max_tokens: 2048,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return res.status(response.status).json({
        error: '솔라 프로 호출 실패',
        details: errorText,
      });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      return res.status(500).json({ error: '빈 응답' });
    }

    let parsed;
    try {
      const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[1]);
      } else {
        parsed = JSON.parse(content.trim());
      }
    } catch (e) {
      try {
        parsed = JSON.parse(content);
      } catch (e2) {
        return res.status(500).json({
          error: '응답 파싱 실패',
          raw: content,
        });
      }
    }

    if (!parsed.interpretation || !parsed.request_summary) {
      return res.status(500).json({
        error: '출력 형식 오류',
        raw: content,
      });
    }

    return res.status(200).json(parsed);
  } catch (error) {
    return res.status(500).json({
      error: error.message || '알 수 없는 오류',
    });
  }
}

export const config = {
  api: {
    bodyParser: {
      limit: '10mb',
    },
  },
};
