// Configuration
const SUMMARY_RATE = 0.10; // 우선 확인 기준 10%

// State
let currentSample = null;
let currentData = null;

// DOM elements
const sampleBtns = document.querySelectorAll('.sample-btn');
const summarySection = document.getElementById('summary');
const failuresSection = document.getElementById('failures');
const anomaliesSection = document.getElementById('anomalies');
const comparisonSection = document.getElementById('comparison');
const failureList = document.getElementById('failure-list');
const noFailures = document.getElementById('no-failures');
const noFailCount = document.getElementById('no-fail-count');

// Load sample data
function loadSample(type) {
  const jsonFile = type === 'semiconductor' ? 'data/sample_semiconductor.json' : 'data/sample_display.json';
  
  fetch(jsonFile)
    .then(response => {
      if (!response.ok) throw new Error('파일 로드 실패');
      return response.json();
    })
    .then(data => {
      currentSample = type;
      currentData = data;
      renderAll();
    })
    .catch(error => {
      console.error('데이터 로드 오류:', error);
    });
}

// Render all sections
function renderAll() {
  renderSummary();
  renderFailures();
  renderAnomalies();
  renderComparison();
  
  // Show sections
  summarySection.hidden = false;
  failuresSection.hidden = false;
  anomaliesSection.hidden = false;
  comparisonSection.hidden = false;
  
  // 데이터 처리 내역 표시
  const dp = document.getElementById('data-processing');
  if (dp) dp.style.display = 'block';
  
  // 솔라 프로 해석 요청 트리거
  triggerInterpretation();
}

// Render summary
function renderSummary() {
  const { all_wafers, meta } = currentData;
  const totalProducts = all_wafers.length;
  const failProducts = all_wafers.filter(w => w.fail_rate > 0).length;
  const alertProducts = all_wafers.filter(w => w.fail_rate >= SUMMARY_RATE).length;
  const urgentCount = all_wafers.filter(w => w.flag_level === '긴급').length;
  const warnCount = all_wafers.filter(w => w.flag_level === '주의').length;
  const anomalyProducts = all_wafers.filter(w => w.has_anomaly).length;
  
  document.getElementById('total-products').textContent = totalProducts;
  document.getElementById('fail-products').textContent = failProducts;
  document.getElementById('alert-products').textContent = alertProducts;
  document.getElementById('urgent-count').textContent = urgentCount;
  document.getElementById('warn-count').textContent = warnCount;
  document.getElementById('anomaly-products').textContent = anomalyProducts;
  document.getElementById('deduplicated').textContent = meta?.duplicate_rows_removed ?? meta?.deduplicated ?? '-';
}

// Render failures
function renderFailures() {
  const { all_wafers } = currentData;
  
  // Separate by flag level
  const urgent = all_wafers.filter(w => w.flag_level === '긴급');
  const warn = all_wafers.filter(w => w.flag_level === '주의');
  const reference = all_wafers.filter(w => w.flag_level === '참고');
  const noFail = all_wafers.filter(w => w.fail_rate === 0);
  
  // Has anomaly reference products
  const referenceWithAnomaly = reference.filter(w => w.has_anomaly);
  const referenceWithoutAnomaly = reference.filter(w => !w.has_anomaly);
  
  // Sort by fail rate descending
  urgent.sort((a, b) => b.fail_rate - a.fail_rate);
  warn.sort((a, b) => b.fail_rate - a.fail_rate);
  referenceWithAnomaly.sort((a, b) => b.fail_rate - a.fail_rate);
  referenceWithoutAnomaly.sort((a, b) => b.fail_rate - a.fail_rate);
  
  // Build failure list
  failureList.innerHTML = '';
  
  // Alert and warn items
  const alertWarnItems = [...urgent, ...warn];
  alertWarnItems.forEach(w => {
    failureList.appendChild(createFailureItem(w, w.flag_level));
  });
  
  // Reference items with anomaly (shown at top)
  referenceWithAnomaly.forEach(w => {
    failureList.appendChild(createFailureItem(w, 'reference', true));
  });
  
  // "참고 N개 보기" 버튼 (참고 제품이 있고 이상 징후가 없는 제품이 있을 때)
  if (referenceWithoutAnomaly.length > 0) {
    // 참고 제품 컨테이너 (기본 숨김)
    const refList = document.createElement('div');
    refList.id = 'reference-list';
    refList.hidden = true;
    referenceWithoutAnomaly.forEach(w => {
      refList.appendChild(createFailureItem(w, 'reference', false));
    });
    
    const viewMoreBtn = document.createElement('button');
    viewMoreBtn.className = 'view-more-reference-btn';
    const refCount = referenceWithoutAnomaly.length;
    viewMoreBtn.textContent = `참고 ${refCount}개 보기`;
    viewMoreBtn.onclick = () => {
      refList.hidden = !refList.hidden;
      viewMoreBtn.textContent = refList.hidden ? `참고 ${refCount}개 보기` : `참고 ${refCount}개 접기`;
    };
    
    failureList.appendChild(viewMoreBtn);
    failureList.appendChild(refList);
  }
  
  // No failures count
  if (noFail.length > 0) {
    noFailCount.textContent = noFail.length;
    noFailures.hidden = false;
  } else {
    noFailures.hidden = true;
  }
}

// Create failure item element
function createFailureItem(wafer, level, isAnomalyReference) {
  const cls = level === '긴급' ? 'alert' : level === '주의' ? 'warn' : 'reference';
  const div = document.createElement('div');
  div.className = `failure-item ${cls}`;
  
  // Header
  const header = document.createElement('div');
  header.className = 'failure-header';
  
  const headerContent = document.createElement('div');
  headerContent.className = 'failure-header-content';
  
  const idSpan = document.createElement('span');
  idSpan.className = 'failure-id';
  idSpan.textContent = wafer.id;
  
  const lotSpan = document.createElement('span');
  lotSpan.className = 'failure-lot';
  lotSpan.textContent = `로트 ${wafer.lot}`;
  
  headerContent.appendChild(idSpan);
  headerContent.appendChild(document.createTextNode(' '));
  headerContent.appendChild(lotSpan);
  
  // Badge
  const badge = document.createElement('span');
  badge.className = `failure-badge ${cls}`;
  badge.textContent = level === '긴급' ? '긴급' : level === '주의' ? '주의' : '참고';
  header.appendChild(badge);
  
  // Rate
  const rateSpan = document.createElement('span');
  rateSpan.className = `failure-rate ${cls}`;
  rateSpan.textContent = `${(wafer.fail_rate * 100).toFixed(1)}%`;
  headerContent.appendChild(document.createTextNode(' '));
  headerContent.appendChild(rateSpan);
  
  header.appendChild(headerContent);
  
  div.appendChild(header);
  
  // has-anomaly 클래스 추가 (참고 N개 보기 버튼에서 제외용)
  if (cls === 'reference' && isAnomalyReference) {
    div.classList.add('has-anomaly');
  }
  
  // Reason
  const reason = document.createElement('div');
  reason.className = 'failure-reason';
  
  let reasonText = `불량률 ${(wafer.fail_rate * 100).toFixed(1)}% (기준 ${SUMMARY_RATE * 100}%)`;
  if (wafer.anomalies && wafer.anomalies.length > 0) {
    reasonText += ' / ' + wafer.anomalies.map(a => a.text).join(' / ');
  }
  reason.textContent = reasonText;
  
  div.appendChild(reason);
  
  return div;
}

// Render anomalies
function renderAnomalies() {
  const { all_wafers, repeat_positions, lot_bias_summary, lot_mean_rates } = currentData;
  
  // Group by lot
  const byLot = {};
  all_wafers.forEach(w => {
    if (w.anomalies && w.anomalies.length > 0) {
      if (!byLot[w.lot]) byLot[w.lot] = [];
      byLot[w.lot].push(w);
    }
  });
  
  // Create tabs
  const tabs = document.getElementById('anomaly-tabs');
  tabs.innerHTML = '';
  
  const lots = Object.keys(byLot).sort();
  lots.forEach(lot => {
    const tab = document.createElement('button');
    tab.className = 'anomaly-tab';
    if (lot === lots[0]) tab.classList.add('active');
    tab.textContent = `로트 ${lot} (${byLot[lot].length}개)`;
    tab.onclick = () => {
      tabs.querySelectorAll('.anomaly-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      renderLotAnomalies(lot, byLot[lot]);
    };
    tabs.appendChild(tab);
  });
  
  // Default: render first lot
  if (lots.length > 0) {
    renderLotAnomalies(lots[0], byLot[lots[0]]);
  }
  
  // Repeat positions card
  if (repeat_positions && repeat_positions.items && repeat_positions.items.length > 0) {
    document.getElementById('repeat-positions-card').hidden = false;
    const repeatContent = document.getElementById('repeat-positions-content');
    repeatContent.innerHTML = '';
    
    repeat_positions.items.forEach(item => {
      const div = document.createElement('div');
      div.className = 'repeat-position-item';
      
      const coords = document.createElement('div');
      coords.className = 'repeat-position-coords';
      coords.textContent = `위치 (${item.x}, ${item.y})`;
      
      const rate = document.createElement('div');
      rate.className = 'repeat-position-rate';
      rate.textContent = `불량률 ${(item.rate * 100).toFixed(1)}%`;
      
      const lots = document.createElement('div');
      lots.className = 'repeat-position-lots';
      lots.textContent = `${item.lots_high}/${item.lots_total} 로트`;
      
      div.appendChild(coords);
      div.appendChild(rate);
      div.appendChild(lots);
      repeatContent.appendChild(div);
    });
  }
  
  // Lot bias card
  if (lot_bias_summary && Array.isArray(lot_bias_summary)) {
    const biasedLots = lot_bias_summary.filter(l => l.is_biased);
    if (biasedLots.length > 0) {
      document.getElementById('lot-bias-card').hidden = false;
      const lotBiasContent = document.getElementById('lot-bias-content');
      lotBiasContent.innerHTML = '';
      
      biasedLots.forEach(lot => {
        const div = document.createElement('div');
        div.className = 'lot-bias-item';
        
        const lotName = document.createElement('div');
        lotName.className = 'lot-bias-lot';
        lotName.textContent = `로트 ${lot.lot}`;
        
        const rate = document.createElement('div');
        rate.className = 'lot-bias-rate';
        rate.textContent = `평균 불량률 ${(lot.mean_fail_rate * 100).toFixed(1)}% (다른 로트 평균 ${(lot.other_mean * 100).toFixed(1)}%)`;
        
        div.appendChild(lotName);
        div.appendChild(rate);
        lotBiasContent.appendChild(div);
      });
    }
  }
}

// Render lot anomalies
function renderLotAnomalies(lot, wafers) {
  const content = document.getElementById('anomaly-content');
  
  // Group by product
  let html = '';
  wafers.forEach(w => {
    html += `<div class="anomaly-product-header">${w.id} (로트 ${w.lot}, 불량률 ${(w.fail_rate * 100).toFixed(1)}%)</div>`;
    html += `<div class="anomaly-product-items">`;
    
    w.anomalies.forEach(a => {
      const typeLabel = a.type === 'cluster' ? '군집' : 
                        a.type === 'zone_bias' ? '영역 몰림' : 
                        a.type === 'direction' ? '방향' : a.type;
      
      html += `<div class="anomaly-item">`;
      html += `<span class="anomaly-type">${typeLabel}</span>`;
      html += `<span class="anomaly-text">${a.text}</span>`;
      html += `</div>`;
    });
    
    html += `</div>`;
  });
  
  content.innerHTML = html;
}

// Render comparison
function renderComparison() {
  const { lots, zone_overall, lot_mean_rates } = currentData;
  
  // Lots table
  const lotsBody = document.getElementById('lots-body');
  lotsBody.innerHTML = '';
  
  const sortedLots = [...lots].sort((a, b) => b.mean_fail_rate - a.mean_fail_rate);
  sortedLots.forEach(lot => {
    const tr = document.createElement('tr');
    
    const tdLot = document.createElement('td');
    tdLot.textContent = lot.lot;
    
    const tdCount = document.createElement('td');
    tdCount.textContent = lot.wafers;
    
    const tdRate = document.createElement('td');
    tdRate.textContent = `${(lot.mean_fail_rate * 100).toFixed(2)}%`;
    
    const tdUrgent = document.createElement('td');
    tdUrgent.textContent = lot.긴급;
    
    const tdWarn = document.createElement('td');
    tdWarn.textContent = lot.주의;
    
    const tdReference = document.createElement('td');
    tdReference.textContent = lot.참고;
    
    tr.appendChild(tdLot);
    tr.appendChild(tdCount);
    tr.appendChild(tdRate);
    tr.appendChild(tdUrgent);
    tr.appendChild(tdWarn);
    tr.appendChild(tdReference);
    
    lotsBody.appendChild(tr);
  });
  
  // Zone overall
  if (zone_overall) {
    document.getElementById('zone-overall-card').hidden = false;
    const zoneContent = document.getElementById('zone-overall-content');
    zoneContent.innerHTML = '';
    
    const zones = [
      { key: 'edge', name: '가장자리' },
      { key: 'center', name: '중앙' },
      { key: 'middle', name: '중간' }
    ];
    zones.forEach(zone => {
      const zoneData = zone_overall[zone.key];
      if (zoneData !== undefined) {
        const div = document.createElement('div');
        div.className = 'zone-item';
        
        const name = document.createElement('span');
        name.className = 'zone-name';
        name.textContent = zone.name;
        
        const rate = document.createElement('span');
        rate.className = 'zone-rate';
        rate.textContent = `평균 불량률 ${(zoneData * 100).toFixed(2)}%`;
        
        div.appendChild(name);
        div.appendChild(rate);
        zoneContent.appendChild(div);
      }
    });
  }
}

// Footer data
function renderFooter() {
  const { meta } = currentData;
  if (meta) {
    document.getElementById('original-rows').textContent = meta.raw_rows ?? meta.original_rows ?? '-';
    document.getElementById('dedup-rows').textContent = meta.duplicate_rows_removed ?? meta.deduplicated ?? '-';
    document.getElementById('product-count').textContent = meta.wafers ?? meta.products ?? '-';
  }
}

// Update renderAll to include footer
const originalRenderAll = renderAll;
renderAll = function() {
  originalRenderAll();
  renderFooter();
};

// Event listeners
sampleBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const sampleType = btn.dataset.sample;
    loadSample(sampleType);
  });
});

// Initial load - show placeholder
document.addEventListener('DOMContentLoaded', () => {
  // Show default message
  summarySection.hidden = true;
  failuresSection.hidden = true;
  anomaliesSection.hidden = true;
  comparisonSection.hidden = true;
});

// DOM 요소 가져오기
const interpretationSection = document.getElementById('interpretation');
const interpretationLoading = document.getElementById('interpretation-loading');
const interpretationError = document.getElementById('interpretation-error');
const interpretationContent = document.getElementById('interpretation-content');
const inspectionRequestSection = document.getElementById('inspection-request');
const requestLoading = document.getElementById('request-loading');
const requestContent = document.getElementById('request-content');
const copyRequestBtn = document.getElementById('copy-request-btn');
const copyNotification = document.getElementById('copy-notification');

// 업로드 분석 DOM 요소
const uploadFileInput = document.getElementById('upload-file-input');
const uploadRunBtn = document.getElementById('upload-run-btn');
const uploadStatus = document.getElementById('upload-status');
const uploadStep1 = document.getElementById('upload-step1');
const uploadStep2 = document.getElementById('upload-step2');
const uploadStep3 = document.getElementById('upload-step3');
const uploadStep4 = document.getElementById('upload-step4');
const uploadStep5 = document.getElementById('upload-step5');
const uploadResultLine = document.getElementById('upload-result-line');
const uploadError = document.getElementById('upload-error');
let pyodide = null;

// API 키 입력 요소
// API 키는 서버에서 환경변수(UPSTAGE_API_KEY)로 관리됨

// 솔라 프로 해석 요청 트리거
function triggerInterpretation() {
  // 로딩 표시
  interpretationLoading.hidden = false;
  interpretationLoading.style.display = 'block';
  requestLoading.hidden = false;
  requestLoading.style.display = 'block';
  interpretationError.hidden = true;
  interpretationError.style.display = 'none';
  interpretationContent.innerHTML = '';
  
  // 요약 데이터 준비 및 호출
  const summary = prepareSummary();
  fetchInterpretation(summary);
}

// 요약 데이터 준비
function prepareSummary() {
  const { all_wafers, lot_bias_summary, repeat_positions } = currentData;
  
  // 긴급·주의 제품 (상위 10개)
  const urgentWarn = all_wafers
    .filter(w => w.flag_level === '긴급' || w.flag_level === '주의')
    .sort((a, b) => b.fail_rate - a.fail_rate)
    .slice(0, 10);
  
  // 이상 징후가 있는 참고 제품
  const referenceWithAnomaly = all_wafers
    .filter(w => w.flag_level === '참고' && w.has_anomaly)
    .sort((a, b) => b.fail_rate - a.fail_rate)
    .slice(0, 5);
  
  // 로트 몰림
  const biasedLots = (lot_bias_summary || [])
    .filter(l => l.is_biased)
    .map(l => ({
      lot: l.lot,
      mean_fail_rate: l.mean_fail_rate,
      other_mean: l.other_mean,
    }));
  
  // 반복 불량 위치
  const repeatPositions = (repeat_positions?.items || []).map(p => ({
    x: p.x,
    y: p.y,
    rate: p.rate,
    lots_high: p.lots_high,
    lots_total: p.lots_total,
  }));
  
  return {
    product_count: all_wafers.length,
    summary_rate: SUMMARY_RATE,
    urgent_products: urgentWarn.map(w => ({
      id: w.id,
      lot: w.lot,
      fail_rate: w.fail_rate,
      flag_level: w.flag_level,
      anomaly_text: w.anomalies?.map(a => a.text).join(' / ') || '',
    })),
    reference_with_anomaly_count: referenceWithAnomaly.length,
    reference_with_anomaly_examples: referenceWithAnomaly.map(w => ({
      id: w.id,
      lot: w.lot,
      fail_rate: w.fail_rate,
      anomaly_text: w.anomalies?.map(a => a.text).join(' / ') || '',
    })),
    lot_bias: biasedLots,
    repeat_positions: repeatPositions,
  };
}

// 솔라 프로 호출
async function fetchInterpretation(summary) {
  try {
    const response = await fetch('/api/interpret', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: summary,
      }),
      signal: AbortSignal.timeout(25000),
    });
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `HTTP 오류: ${response.status}`);
    }
    
    const data = await response.json();
    
    // 검증 (1차)
    const validationResult = validateResponse(summary, data);
    if (!validationResult.valid) {
      console.warn('검증 실패 (1차):', validationResult.reason);
      // 1회 재시도 (로딩 유지)
      try {
        const retryResponse = await fetch('/api/interpret', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ summary: summary }),
          signal: AbortSignal.timeout(25000),
        });
        if (!retryResponse.ok) {
          const retryErrorData = await retryResponse.json().catch(() => ({}));
          throw new Error(retryErrorData.error || `HTTP 오류: ${retryResponse.status}`);
        }
        const retryData = await retryResponse.json();
        const retryValidationResult = validateResponse(summary, retryData);
        if (!retryValidationResult.valid) {
          console.warn('검증 실패 (2차):', retryValidationResult.reason);
          showInterpretationError('해석 문장을 검증할 수 없어 템플릿만 표시합니다.');
          buildAndShowInspectionRequest(null);
          return;
        }
        // 재시도 성공 → 해석 표시
        interpretationLoading.hidden = true;
        interpretationLoading.style.display = 'none';
        requestLoading.hidden = true;
        requestLoading.style.display = 'none';
        interpretationContent.innerHTML = retryData.interpretation;
        interpretationSection.hidden = false;
        interpretationSection.style.display = 'block';
        buildAndShowInspectionRequest(retryData.request_summary);
        return;
      } catch (retryError) {
        console.error('재시도 오류:', retryError);
        showInterpretationError('해석 문장을 검증할 수 없어 템플릿만 표시합니다.');
        buildAndShowInspectionRequest(null);
        return;
      }
    }
    
    // 해석 표시 (1차 성공)
    interpretationLoading.hidden = true;
    interpretationLoading.style.display = 'none';
    requestLoading.hidden = true;
    requestLoading.style.display = 'none';
    
    interpretationContent.innerHTML = data.interpretation;
    interpretationSection.hidden = false;
    interpretationSection.style.display = 'block';
    
    // 요청서 표시
    buildAndShowInspectionRequest(data.request_summary);
    

  } catch (error) {
    console.error('솔라 프로 호출 오류:', error);
    interpretationLoading.hidden = true;
    interpretationLoading.style.display = 'none';
    requestLoading.hidden = true;
    requestLoading.style.display = 'none';
    
    if (error.name === 'TimeoutError' || error.message.includes('timeout')) {
      showInterpretationError('해석이 시간 초과되어 불러오지 못했습니다. 위 숫자 결과는 그대로 유효합니다.');
    } else {
      showInterpretationError('해석을 불러오지 못했습니다. 위 숫자 결과는 그대로 유효합니다.');
    }
    
    buildAndShowInspectionRequest(null);
  }
}

// 검증 함수
function validateResponse(summary, response) {
  if (!response?.interpretation || !response?.request_summary) {
    return { valid: false, reason: '출력 형식 오류' };
  }
  
  // 입력 summary에서 비율 값 추출 (fail_rate, rate, mean_fail_rate, other_mean 등)
  const inputRates = new Set();
  function collectRates(obj) {
    if (typeof obj === 'number') {
      if (obj >= 0 && obj <= 1) {
        inputRates.add(obj);
      }
    } else if (typeof obj === 'string') {
      for (const m of obj.matchAll(/(\d+\.?\d*)\s*%/g)) {
        const n = parseFloat(m[1]);
        if (!isNaN(n) && n >= 0 && n <= 100) {
          inputRates.add(n / 100);
        }
      }
    } else if (Array.isArray(obj)) {
      obj.forEach(collectRates);
    } else if (typeof obj === 'object' && obj !== null) {
      Object.values(obj).forEach(collectRates);
    }
  }
  collectRates(summary);
  
  // 고정 기준값 10%는 입력에 없어도 항상 허용
  inputRates.add(0.10);
  
  // 퍼센트 숫자(15.9% 형태)만 검증, 정수는 검증하지 않음
  const pctPattern = /(\d+\.?\d*)\s*%/g;
  
  function checkText(text) {
    if (!text) return true;
    let match;
    while ((match = pctPattern.exec(text)) !== null) {
      const pctValue = parseFloat(match[1]);
      if (isNaN(pctValue) || pctValue <= 0 || pctValue > 100) continue;
      const rateValue = pctValue / 100;
      let found = false;
      for (const inputRate of inputRates) {
        if (Math.abs(rateValue - inputRate) <= 0.005) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    return true;
  }
  
  // 0~1 사이 소수(0.159 등)가 문장에 있으면 입력으로 보고 비교 (±0.001)
  const decimalPattern = /(?<!\d)(\d+\.\d{3,})(?!\d|%)/g;
  
  function checkDecimals(text) {
    if (!text) return true;
    let match;
    while ((match = decimalPattern.exec(text)) !== null) {
      const val = parseFloat(match[1]);
      if (isNaN(val) || val <= 0 || val >= 1) continue;
      let found = false;
      for (const inputRate of inputRates) {
        if (Math.abs(val - inputRate) <= 0.001) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    return true;
  }
  
  if (!checkText(response.interpretation) || !checkDecimals(response.interpretation)) {
    return { valid: false, reason: '해석 문장에 입력에 없는 비율이 포함됨' };
  }
  if (!checkText(response.request_summary) || !checkDecimals(response.request_summary)) {
    return { valid: false, reason: '요청서 문장에 입력에 없는 비율이 포함됨' };
  }
  
  return { valid: true };
}

// 숫자 추출
function extractNumbers(obj) {
  const numbers = new Set();
  const ROUND = 0.001;
  
  function roundNum(n) {
    return Math.round(n / ROUND) * ROUND;
  }
  
  function extract(value) {
    if (typeof value === 'number') {
      numbers.add(roundNum(value));
    } else if (typeof value === 'string') {
      // 퍼센트 숫자 추출 (예: "24.6%" → 0.246)
      const pctMatches = value.match(/(\d+\.?\d*)\s*%/g);
      if (pctMatches) {
        pctMatches.forEach(m => {
          const n = parseFloat(m);
          if (!isNaN(n)) numbers.add(roundNum(n / 100));
        });
      }
      // 일반 숫자 추출 (% 뒤의 숫자는 제외)
      let remaining = value;
      if (pctMatches) {
        pctMatches.forEach(m => {
          remaining = remaining.replace(m, '');
        });
      }
      const numMatches = remaining.match(/\b(\d+\.?\d*)\b/g);
      if (numMatches) {
        numMatches.forEach(m => {
          const n = parseFloat(m);
          if (!isNaN(n)) numbers.add(roundNum(n));
        });
      }
    } else if (Array.isArray(value)) {
      value.forEach(extract);
    } else if (typeof value === 'object' && value !== null) {
      Object.values(value).forEach(extract);
    }
  }
  
  extract(obj);
  return numbers;
}

// 템플릿 기반 점검 요청서 생성
function buildInspectionRequest(aiSummary) {
  const { all_wafers, lot_bias_summary, repeat_positions } = currentData;
  
  const urgentWarn = all_wafers
    .filter(w => w.flag_level === '긴급' || w.flag_level === '주의')
    .sort((a, b) => b.fail_rate - a.fail_rate)
    .slice(0, 10);
  
  const remainingCount = all_wafers.filter(w => 
    (w.flag_level === '긴급' || w.flag_level === '주의') && 
    !urgentWarn.some(uw => uw.id === w.id)
  ).length;
  
  const biasedLots = (lot_bias_summary || [])
    .filter(l => l.is_biased)
    .map(l => `로트 ${l.lot} 평균 불량률 ${(l.mean_fail_rate * 100).toFixed(1)}% (다른 로트 평균 ${(l.other_mean * 100).toFixed(1)}%)`);
  
  const repeatPositions = (repeat_positions?.items || []).map(p => `위치 (${p.x}, ${p.y}) 불량률 ${(p.rate * 100).toFixed(1)}% (${p.lots_high}/${p.lots_total} 로트)`);
  
  let requestHtml = '';
  
  requestHtml += `<h3>점검 요청서 초안</h3>`;
  requestHtml += `<p><strong>대상:</strong> ${currentSample === 'semiconductor' ? '반도체 웨이퍼' : '디스플레이 패널'} 불량 위치 분석 결과</p>`;
  requestHtml += `<p><strong>분석일:</strong> ${new Date().toLocaleDateString('ko-KR')}</p>`;
  requestHtml += `<p><strong>전체 제품 수:</strong> ${all_wafers.length}개 | <strong>우선 확인 기준:</strong> ${SUMMARY_RATE * 100}% 이상</p>`;
  requestHtml += `<p><strong>불량 제품 수:</strong> ${all_wafers.filter(w => w.fail_rate > 0).length}개 | <strong>이상 징후 있는 제품:</strong> ${all_wafers.filter(w => w.has_anomaly).length}개</p>`;
  
  if (aiSummary) {
    requestHtml += `<p><em>${aiSummary}</em></p>`;
  }
  
  requestHtml += `<h4>우선 확인 대상 제품 (불량률 높은 순, 최대 10개)</h4>`;
  requestHtml += `<ul>`;
  urgentWarn.forEach(w => {
    requestHtml += `<li><strong>${w.id}</strong> (로트 ${w.lot}) - 불량률 ${(w.fail_rate * 100).toFixed(1)}% [${w.flag_level}]`;
    if (w.anomalies && w.anomalies.length > 0) {
      requestHtml += `<br>${w.anomalies.map(a => a.text).join('; ')}`;
    }
    requestHtml += `</li>`;
  });
  if (remainingCount > 0) {
    requestHtml += `<li><em>나머지 ${remainingCount}개 제품 (생략)</em></li>`;
  }
  requestHtml += `</ul>`;
  
  if (biasedLots.length > 0) {
    requestHtml += `<h4>로트 몰림</h4>`;
    requestHtml += `<ul>`;
    biasedLots.forEach(text => {
      requestHtml += `<li>${text}</li>`;
    });
    requestHtml += `</ul>`;
  }
  
  if (repeatPositions.length > 0) {
    requestHtml += `<h4>반복 불량 위치</h4>`;
    requestHtml += `<ul>`;
    repeatPositions.forEach(text => {
      requestHtml += `<li>${text}</li>`;
    });
    requestHtml += `</ul>`;
  }
  
  requestHtml += `<h4>요청 사항</h4>`;
  requestHtml += `<ol>`;
  requestHtml += `<li>불량률이 높은 제품(${urgentWarn.length}개)에 대해 현장 확인 권장</li>`;
  requestHtml += `<li>반복 불량 위치(${repeatPositions.length}곳)에 대해 공정 점검 권장</li>`;
  if (biasedLots.length > 0) {
    requestHtml += `<li>로트 간 불량률 차이가 큰 로트(${biasedLots.length}개)에 대해 로트별 공정 조건 확인 권장</li>`;
  }
  requestHtml += `<li>이상 징후(군집, 영역 몰림)가 있는 제품은 통계적 선별 결과이므로 원인 단정이 아닌 확인 목적으로 접근 권장</li>`;
  requestHtml += `</ol>`;
  
  requestHtml += `<hr>`;
  requestHtml += `<p style="font-size: 0.875rem; color: #64748b;">통계적 선별 결과이며 원인을 단정하지 않습니다.</p>`;
  
  return requestHtml;
}

// 점검 요청서 표시
function buildAndShowInspectionRequest(aiSummary) {
  const requestHtml = buildInspectionRequest(aiSummary);
  requestContent.innerHTML = requestHtml;
  inspectionRequestSection.hidden = false;
  inspectionRequestSection.style.display = 'block';
  copyRequestBtn.hidden = false;
  copyRequestBtn.style.display = 'block';
}

// 복사 버튼
copyRequestBtn.addEventListener('click', () => {
  const text = requestContent.innerText;
  navigator.clipboard.writeText(text).then(() => {
    copyNotification.hidden = false;
    copyNotification.style.display = 'block';
    setTimeout(() => {
      copyNotification.hidden = true;
      copyNotification.style.display = 'none';
    }, 2000);
  }).catch(() => {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      copyNotification.hidden = false;
      copyNotification.style.display = 'block';
      setTimeout(() => {
        copyNotification.hidden = true;
        copyNotification.style.display = 'none';
      }, 2000);
    } catch (e) {
      console.error('복사 실패:', e);
    }
    document.body.removeChild(textarea);
  });
});

// 해석 오류 표시
function showInterpretationError(message) {
  interpretationError.textContent = message;
  interpretationError.hidden = false;
  interpretationError.style.display = 'block';
  interpretationContent.innerHTML = '';
  interpretationSection.hidden = false;
  interpretationSection.style.display = 'block';
  // 로딩 요소 숨기기
  interpretationLoading.hidden = true;
  interpretationLoading.style.display = 'none';
  requestLoading.hidden = true;
  requestLoading.style.display = 'none';
}

// 업로드 파일 선택
uploadFileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    uploadStep1.textContent = `1. 파일 선택: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;
    uploadRunBtn.disabled = false;
  } else {
    uploadStep1.textContent = '1. 파일을 선택하세요.';
    uploadRunBtn.disabled = true;
  }
});

// 분석 시작 버튼
uploadRunBtn.addEventListener('click', runUploadAnalysis);

// Pyodide 업로드 분석 함수
async function runUploadAnalysis() {
  if (!uploadFileInput.files[0]) return;

  uploadRunBtn.disabled = true;
  uploadError.hidden = true;
  uploadError.style.display = 'none';
  uploadResultLine.textContent = '';

  const overallStart = Date.now();

  try {
    // Pyodide 로딩 (첫 업로드 때만)
    uploadStep2.textContent = '2. Pyodide 준비 중...';
    const loadStart = Date.now();
    if (!pyodide) {
      const loadPyodide = window.loadPyodide;
      if (!loadPyodide) throw new Error('Pyodide 로드 함수를 찾을 수 없습니다.');
      pyodide = await loadPyodide();
    }
    const loadMs = Math.round((Date.now() - loadStart) / 1000);
    uploadStep2.textContent = `2. Pyodide 준비 완료 (${loadMs}초)`;

    // 패키지 설치
    uploadStep3.textContent = '3. 패키지 설치 중...';
    const pkgStart = Date.now();
    await pyodide.loadPackage(['numpy', 'pandas', 'scipy']);
    const pkgMs = Math.round((Date.now() - pkgStart) / 1000);
    uploadStep3.textContent = `3. 패키지 설치 완료 (${pkgMs}초)`;

    // CSV 파일을 ArrayBuffer로 읽고 Uint8Array로 Pyodide FS에 쓰기
    uploadStep4.textContent = '4. CSV 읽는 중...';
    const csvStart = Date.now();
    const file = uploadFileInput.files[0];
    const csvBuffer = await file.arrayBuffer();
    const csvBytes = new Uint8Array(csvBuffer);
    const csvMs = Math.round((Date.now() - csvStart) / 1000);
    uploadStep4.textContent = `4. CSV 읽음 (${csvMs}초, ${csvBytes.length}바이트)`;

    const csvPath = '/tmp/input.csv';
    pyodide.FS.writeFile(csvPath, csvBytes);

    // analyze_wafer.py 다운로드 및 FS에 쓰기
    uploadStep5.textContent = '5. 분석 스크립트 준비 중...';
    const scriptStart = Date.now();
    const scriptResponse = await fetch('scripts/analyze_wafer.py');
    const scriptText = await scriptResponse.text();
    const scriptMs = Math.round((Date.now() - scriptStart) / 1000);
    uploadStep5.textContent = `5. 스크립트 준비 완료 (${scriptMs}초)`;

    const scriptPath = '/tmp/analyze_wafer.py';
    pyodide.FS.writeFile(scriptPath, scriptText);

    // 분석 실행
    uploadStep5.textContent = '5. 분석 실행 중...';
    const analyzeStart = Date.now();

    await pyodide.runPythonAsync(`
import sys
import runpy

sys.argv = ['analyze_wafer.py', '${csvPath}', '--out', '/tmp/result.json']
runpy.run_path('${scriptPath}', run_name='__main__')
`);

    const analyzeMs = Math.round((Date.now() - analyzeStart) / 1000);
    uploadStep5.textContent = `5. 분석 완료 (${analyzeMs}초)`;

    // 결과 JSON 읽기
    const resultText = pyodide.FS.readFile('/tmp/result.json', { encoding: 'utf8' });
    const result = JSON.parse(resultText);

    // 현재 데이터에 설정
    currentSample = 'upload';
    currentData = result;

    // 화면 렌더링 (renderAll 사용)
    renderAll();

    const totalSec = Math.round((Date.now() - overallStart) / 1000);
    uploadResultLine.innerHTML = `<span class="done">✓ 분석 완료</span> — 전체 ${totalSec}초`;

  } catch (err) {
    uploadResultLine.innerHTML = '';
    uploadError.hidden = false;
    uploadError.style.display = 'block';
    uploadError.innerHTML = `<strong>분석에 실패했습니다.</strong> 파일 형식(위치 X, Y와 불량 값이 있는 CSV/TXT)을 확인해 주세요.<br><span class="tech-error">${err.message || err}</span>`;
    console.error('업로드 분석 오류:', err);
  } finally {
    uploadRunBtn.disabled = false;
  }
}

// 업로드 오류 표시
function showUploadError(message, techMessage) {
  uploadError.hidden = false;
  uploadError.style.display = 'block';
  uploadError.innerHTML = `<strong>${message}</strong><br><span class="tech-error">${techMessage}</span>`;
}
