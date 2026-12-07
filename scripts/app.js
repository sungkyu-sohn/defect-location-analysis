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
      alert('샘플 데이터를 불러오지 못했습니다.');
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
  
  // Reference items without anomaly (collapsible)
  referenceWithoutAnomaly.forEach(w => {
    failureList.appendChild(createFailureItem(w, 'reference', false));
  });
  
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
  const div = document.createElement('div');
  div.className = `failure-item ${level}`;
  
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
  badge.className = `failure-badge ${level}`;
  badge.textContent = level === '긴급' ? '긴급' : level === '주의' ? '주의' : '참고';
  header.appendChild(badge);
  
  // Rate
  const rateSpan = document.createElement('span');
  rateSpan.className = `failure-rate ${level}`;
  rateSpan.textContent = `${(wafer.fail_rate * 100).toFixed(1)}%`;
  headerContent.appendChild(document.createTextNode(' '));
  headerContent.appendChild(rateSpan);
  
  header.appendChild(headerContent);
  
  // Toggle for reference items
  if (level === '참고' && !isAnomalyReference) {
    const toggle = document.createElement('button');
    toggle.className = 'reference-toggle';
    toggle.textContent = '펼치기';
    toggle.onclick = () => {
      toggle.classList.toggle('open');
      const body = div.querySelector('.failure-body');
      body.classList.toggle('hidden');
      toggle.textContent = toggle.classList.contains('open') ? '접기' : '펼치기';
    };
    header.appendChild(toggle);
  }
  
  div.appendChild(header);
  
  // Reason
  const reason = document.createElement('div');
  reason.className = 'failure-reason';
  
  let reasonText = `불량률 ${(wafer.fail_rate * 100).toFixed(1)}% (기준 ${SUMMARY_RATE * 100}%)`;
  if (wafer.anomalies && wafer.anomalies.length > 0) {
    reasonText += ' / ' + wafer.anomalies.map(a => a.text).join(' / ');
  }
  reason.textContent = reasonText;
  
  div.appendChild(reason);
  
  // Body (hidden by default for reference items)
  if (level === '참고') {
    const body = document.createElement('div');
    body.className = 'failure-body hidden';
    
    if (wafer.zone_fail_rate) {
      const zoneDiv = document.createElement('div');
      zoneDiv.style.marginTop = '0.5rem';
      zoneDiv.style.fontSize = '0.875rem';
      zoneDiv.style.color = '#4b5563';
      zoneDiv.textContent = `영역별 불량률: 가장자리 ${(wafer.zone_fail_rate['가장자리'] * 100).toFixed(1)}%, 중앙 ${(wafer.zone_fail_rate['중앙'] * 100).toFixed(1)}%, 중간 ${(wafer.zone_fail_rate['중간'] * 100).toFixed(1)}%`;
      body.appendChild(zoneDiv);
    }
    
    if (wafer.anomalies && wafer.anomalies.length > 0) {
      const anomaliesDiv = document.createElement('div');
      anomaliesDiv.style.marginTop = '0.5rem';
      anomaliesDiv.style.fontSize = '0.875rem';
      anomaliesDiv.style.color = '#4b5563';
      anomaliesDiv.textContent = `이상 징후: ${wafer.anomalies.map(a => a.text).join(', ')}`;
      body.appendChild(anomaliesDiv);
    }
    
    div.appendChild(body);
  }
  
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
