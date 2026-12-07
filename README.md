# 제조 불량 위치 분석 서비스

위치(X, Y)별 불량 값이 담긴 파일에서 불량이 심한 제품부터 근거와 함께 정리해 주는 서비스입니다.

## 폴더 구조

```
defect-analysis-web/
├── index.html          # 메인 페이지
├── styles/
│   └── main.css        # 스타일 시트
├── scripts/
│   └── app.js          # 클라이언트 측 로직
├── data/
│   ├── sample_semiconductor.json  # 반도체 웨이퍼 샘플 결과
│   ├── sample_display.json        # 디스플레이 패널 샘플 결과
│   ├── synthetic_wafermap_classscale.csv   # 반도체 합성 데이터
│   ├── synthetic_display_classscale.csv    # 디스플레이 합성 데이터
│   ├── synthetic_wafermap_classscale_정답.txt   # 반도체 정답표
│   └── synthetic_display_classscale_정답.txt    # 디스플레이 정답표
└── scripts/
    ├── analyze_wafer.py        # 분석 스크립트 (파이썬)
    └── generate_synthetic.py   # 합성 데이터 생성 스크립트 (파이썬)
```

## 합성 데이터 고지

이 사이트의 샘플 데이터는 실제 제조 데이터가 아닌 **합성 데이터**입니다. numpy의 seed를 고정하여 재현 가능하게 생성되었으며, 교육·데모 목적으로 제공됩니다. 실제 수업·기업 데이터는 포함되어 있지 않습니다.

- 반도체 웨이퍼: 타원형 다이, 기본 불량 ~2%, 특정 로트·웨이퍼에 의도적으로 불량 패턴을 심음
- 디스플레이 패널: 40×24 직사각형 셀, 기본 불량 ~1.5%, 특정 로트·패널에 의도적으로 불량 패턴을 심음

## 사용 방법

1. 브라우저에서 `index.html`을 열어주세요.
2. "반도체 웨이퍼 샘플" 또는 "디스플레이 패널 샘플" 버튼을 클릭하면 분석 결과가 표시됩니다.
3. 로그인 없이 바로 사용할 수 있습니다.

## GitHub에 올리는 방법

1. GitHub 저장소 생성
   ```bash
   git init
   git add .
   git commit -m "초기 커밋"
   git remote add origin https://github.com/사용자명/defect-analysis-web.git
   git push -u origin main
   ```

2. GitHub Pages 활성화 (저장소 설정 → Pages → Source: main 브랜치 → Save)

또는 Vercel 사용을 권장합니다.

## Vercel에 배포하는 방법

1. Vercel 계정 생성 (https://vercel.com)
2. GitHub 저장소 연결
   - Vercel 대시보드 → "New Project" → GitHub 저장소 선택
   - "Import" 클릭
3. 배포 설정
   - Framework Preset: "Static" 선택 (또는 "Other")
   - Build Command: 비워두기
   - Output Directory: 비워두기 (또는 `/` 또는 `.`)
   - "Deploy" 클릭
4. 배포 완료 후 제공되는 URL로 접근

Vercel 무료 플랜으로도 정적 사이트 배포가 가능합니다.

## 기술 스택

- HTML5, CSS3 (반응형 디자인)
- Vanilla JavaScript (외부 라이브러리 없음)
- 정적 파일만 사용 (서버 사이드 처리 없음)

## 주의 사항

- API 키, 비밀번호, 인증 정보 등 민감한 정보는 어디에도 포함되지 않습니다.
- 아직 구현되지 않은 기능(파일 업로드, 점검 요청서 생성, 카톡 알림 등)은 화면에 포함하지 않았습니다.
- 불량이 심하다는 것은 통계적 선별 결과이며, 구체적인 원인을 단정하지 않습니다.

## 분석 스크립트

`scripts/analyze_wafer.py`는 위치(X, Y)별 불량 값이 담긴 CSV 파일을 읽어 불량이 심한 제품을 분석하고 JSON 결과를 출력합니다.

```bash
python3 scripts/analyze_wafer.py data/synthetic_wafermap_classscale.csv --pass-bins 1 --out data/sample_semiconductor.json
```

자세한 사용법은 `scripts/analyze_wafer.py --help`를 확인하세요.

## 합성 데이터 생성

`scripts/generate_synthetic.py`는 numpy seed를 고정하여 재현 가능한 합성 데이터를 생성합니다.

```bash
python3 scripts/generate_synthetic.py
```

## 라이선스

이 프로젝트는 교육·데모 목적으로 제공됩니다. 합성 데이터 생성 스크립트와 분석 스크립트는 자유롭게 사용·수정할 수 있습니다.
