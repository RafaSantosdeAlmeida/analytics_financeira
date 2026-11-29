const palette = ['#176b53', '#e47d61', '#477a99', '#d7a643', '#745e8b', '#64a58d'];
const accountPalette = [
  '#176b53', '#e47d61', '#477a99', '#d7a643', '#745e8b', '#64a58d',
  '#c35b3f', '#395d8a', '#8a6b24', '#a04d78', '#3c7f7a', '#68753d',
];
const analysisHeaders = [
  ['cnpj_cia', 'CNPJ'],    
  ['denom_cia', 'Empresa'],
  ['codigo_negociacao', 'Código'],
  ['setor', 'Setor'],
  ['subsetor', 'Subsetor'],
  ['segmento', 'Segmento'],
  ['periodo', 'Período'],
  ['tipo_periodo', 'Tipo de período'],
  ['grupo_dfp', 'Modalidade'],
  ['dt_ini_exerc', 'Início'],
  ['dt_fim_exerc', 'Fim'],
  ['cd_conta', 'Código da conta'],
  ['ds_conta_empresa', 'Conta da empresa'],
  ['cd_conta_segmento', 'Conta do segmento'],
  ['ds_conta_segmento', 'Descrição do segmento'],
  ['operacao', 'Operação'],
  ['moeda', 'Moeda'],
  ['escala_moeda', 'Escala'],
  ['vl_conta', 'Valor'],
  ['origem_valor', 'Origem do valor'],
  ['st_conta_fixa', 'Fixa'],
];

const state = {
  activeBatchId: null,
  activeBatchLayer: 'raw',
  batches: [],
  batchErrorCharts: { invalid: null, review: null },
  batchTable: {
    columns: [],
    filters: {},
    filterTimer: null,
    offset: 0,
    pageSize: 100,
    requestId: 0,
  },
  analysisParams: { individual: null, comparative: null },
  analysisPeriods: { individual: null, comparative: null },
  charts: { individual: {}, comparative: {} },
  analysisResults: { individual: null, comparative: null },
  activePicker: null,
};

const byId = (id) => document.getElementById(id);

function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = `toast${isError ? ' is-error' : ''}`;
  toast.textContent = message;
  byId('toast-region').append(toast);
  window.setTimeout(() => toast.remove(), 4800);
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok) {
    const body = contentType.includes('application/json') ? await response.json() : null;
    throw new Error(body?.error ?? `Falha na solicitação (${response.status}).`);
  }
  return contentType.includes('application/json') ? response.json() : response;
}

function formatNumber(value) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(number)
    : String(value);
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString('pt-BR');
}

function safeCell(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function makeTable(headers, rows, {
  statusField = null,
  formatValue = null,
  columnFilters = null,
} = {}) {
  const table = document.createElement('table');
  const head = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const header of headers) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = header.label;
    if (header.key === 'vl_conta') cell.classList.add('numeric-header');
    headerRow.append(cell);
  }
  head.append(headerRow);
  if (columnFilters) {
    const filterRow = document.createElement('tr');
    filterRow.className = 'table-filter-row';
    for (const header of headers) {
      const cell = document.createElement('th');
      cell.scope = 'col';
      if (header.key === 'status_validacao') {
        const select = document.createElement('select');
        select.className = 'column-filter';
        select.dataset.columnFilter = header.key;
        select.setAttribute('aria-label', `Filtrar ${header.label}`);
        for (const [value, label] of [
          ['', 'Todos'],
          ['PENDENTE', 'Pendente'],
          ['VALIDO', 'Válido'],
          ['INVALIDO', 'Inválido'],
          ['REVISAR', 'Revisar'],
        ]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          select.append(option);
        }
        select.value = columnFilters[header.key] ?? '';
        cell.append(select);
      } else {
        const input = document.createElement('input');
        input.type = 'search';
        input.className = 'column-filter';
        input.dataset.columnFilter = header.key;
        input.placeholder = 'Filtrar';
        input.setAttribute('aria-label', `Filtrar ${header.label}`);
        input.value = columnFilters[header.key] ?? '';
        cell.append(input);
      }
      filterRow.append(cell);
    }
    head.append(filterRow);
  }
  const body = document.createElement('tbody');

  for (const row of rows) {
    const tableRow = document.createElement('tr');
    for (const header of headers) {
      const cell = document.createElement('td');
      const value = row[header.key];
      if (header.key === statusField) {
        const pill = document.createElement('span');
        pill.className = `status-pill status-${value}`;
        pill.textContent = safeCell(value);
        cell.append(pill);
      } else {
        const formatted = formatValue?.(header.key, value);
        cell.textContent = formatted ?? (header.key === 'cd_conta_segmento' && value == null
          ? 'NULL'
          : safeCell(value));
        if (header.key === 'vl_conta') cell.classList.add('numeric-cell');
      }
      tableRow.append(cell);
    }
    body.append(tableRow);
  }

  if (!rows.length) {
    const emptyRow = document.createElement('tr');
    const emptyCell = document.createElement('td');
    emptyCell.colSpan = headers.length;
    emptyCell.className = 'empty-state';
    emptyCell.textContent = 'Nenhum registro nesta etapa.';
    emptyRow.append(emptyCell);
    body.append(emptyRow);
  }

  table.append(head, body);
  return table;
}

function renderRawTable(container, rows) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row.dados ?? {})))];
  const headers = [
    { key: 'numero_linha_origem', label: 'Linha' },
    ...columns.map((key) => ({ key: `dados.${key}`, label: key })),
  ];
  const normalized = rows.map((row) => {
    const output = { numero_linha_origem: row.numero_linha_origem };
    for (const key of columns) output[`dados.${key}`] = row.dados?.[key];
    return output;
  });
  container.replaceChildren(makeTable(headers, normalized));
}

function renderStagingTable(container, rows) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row.dados ?? {})))];
  if (columns.length) state.batchTable.columns = columns;
  const visibleColumns = columns.length ? columns : state.batchTable.columns;
  const headers = [
    { key: 'id_raw_linha', label: 'Raw ID' },
    ...visibleColumns.map((key) => ({ key: `dados.${key}`, label: key })),
    { key: 'status_validacao', label: 'Status' },
    { key: 'erro_validacao', label: 'Erro de validação' },
  ];
  const normalized = rows.map((row) => {
    const output = {
      id_raw_linha: row.id_raw_linha,
      status_validacao: row.status_validacao,
      erro_validacao: row.erro_validacao,
    };
    for (const key of visibleColumns) output[`dados.${key}`] = row.dados?.[key];
    return output;
  });
  const activeFilter = container.contains(document.activeElement)
    ? document.activeElement.dataset.columnFilter
    : null;
  const selectionStart = document.activeElement instanceof HTMLInputElement
    ? document.activeElement.selectionStart
    : null;
  container.replaceChildren(makeTable(headers, normalized, {
    statusField: 'status_validacao',
    columnFilters: state.batchTable.filters,
  }));
  if (activeFilter) {
    const replacement = [...container.querySelectorAll('[data-column-filter]')]
      .find((field) => field.dataset.columnFilter === activeFilter);
    replacement?.focus({ preventScroll: true });
    if (replacement instanceof HTMLInputElement && selectionStart !== null) {
      replacement.setSelectionRange(selectionStart, selectionStart);
    }
  }
}

function statCard(label, value, isError = false) {
  const card = document.createElement('div');
  card.className = `stat${isError ? ' is-error' : ''}`;
  const labelNode = document.createElement('span');
  labelNode.className = 'stat-label';
  labelNode.textContent = label;
  const valueNode = document.createElement('span');
  valueNode.className = 'stat-value';
  valueNode.textContent = formatNumber(value ?? 0);
  card.append(labelNode, valueNode);
  return card;
}

function renderStats(batch) {
  const stagingReady = batch.qtd_linhas_staging > 0;
  const cards = [
    ['Linhas raw', batch.qtd_linhas_raw],
    ['Na staging', stagingReady ? batch.qtd_linhas_staging : '—'],
    ['Válidas', stagingReady ? batch.contagem_status?.VALIDO ?? 0 : '—'],
    ['Inválidas', stagingReady ? batch.contagem_status?.INVALIDO ?? 0 : '—'],
    ['Revisar', stagingReady ? batch.contagem_status?.REVISAR ?? 0 : '—'],
  ];
  byId('batch-stats').replaceChildren(...cards.map(([label, count], index) =>
    statCard(label, count, index >= 3 && stagingReady && count > 0)));
}

function wrapChartLabel(value, maxLength = 34) {
  const lines = [];
  let line = '';
  for (const word of value.split(/\s+/)) {
    if (line && `${line} ${word}`.length > maxLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function renderErrorChart({ key, errors, canvasId, emptyId, totalId, emptyMessage, color }) {
  const canvasPanel = byId(canvasId);
  const empty = byId(emptyId);
  const total = byId(totalId);
  canvasPanel.hidden = !errors.length;
  empty.hidden = Boolean(errors.length);
  total.textContent = `${errors.length} ${errors.length === 1 ? 'motivo' : 'motivos'}`;
  if (!errors.length) {
    empty.textContent = emptyMessage;
    return;
  }

  canvasPanel.hidden = false;
  const chartWidth = canvasPanel.clientWidth
    || window.innerWidth * (window.innerWidth <= 700 ? 0.8 : 0.43);
  const maxLabelLength = Math.min(34, Math.max(18, Math.floor(chartWidth * 0.42 / 6)));
  const labels = errors.map((error) => error.tipo);
  const values = errors.map((error) => error.quantidade);
  canvasPanel.style.height = `${Math.max(190, errors.reduce((height, error) =>
    height + Math.max(38, wrapChartLabel(error.tipo, maxLabelLength).length * 14 + 18), 0))}px`;
  const canvas = canvasPanel.querySelector('canvas');
  state.batchErrorCharts[key] = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: color,
        borderRadius: 4,
        barThickness: 18,
        maxBarThickness: 22,
      }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (context) => `${formatNumber(context.parsed.x)} linhas` } },
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: '#edf1ee' },
          ticks: { precision: 0, color: '#829087', font: { family: 'DM Mono', size: 9 } },
        },
        y: {
          grid: { display: false },
          ticks: {
            autoSkip: false,
            color: '#53665c',
            font: { family: 'DM Sans', size: 10 },
            callback: (value) => wrapChartLabel(labels[Number(value)] ?? '', maxLabelLength),
          },
        },
      },
    },
  });
}

function renderBatchErrors(batch, layer) {
  const section = byId('batch-errors');
  const empty = byId('batch-errors-empty');
  const invalidBlock = byId('batch-invalid-block');
  const reviewBlock = byId('batch-review-block');
  for (const chart of Object.values(state.batchErrorCharts)) chart?.destroy();
  state.batchErrorCharts = { invalid: null, review: null };
  section.hidden = layer !== 'staging';
  empty.hidden = true;
  invalidBlock.hidden = true;
  reviewBlock.hidden = true;
  if (section.hidden) return;

  if (!batch.qtd_linhas_staging) {
    empty.textContent = 'Envie o lote para staging para ver as contagens por etapa.';
    empty.hidden = false;
    return;
  }

  invalidBlock.hidden = false;
  reviewBlock.hidden = false;
  renderErrorChart({
    key: 'invalid',
    errors: batch.contagem_erros_validacao ?? [],
    canvasId: 'batch-invalid-canvas',
    emptyId: 'batch-invalid-empty',
    totalId: 'batch-invalid-total',
    emptyMessage: 'Nenhuma linha inválida neste lote.',
    color: '#d16f51',
  });
  renderErrorChart({
    key: 'review',
    errors: batch.contagem_erros_revisao ?? [],
    canvasId: 'batch-review-canvas',
    emptyId: 'batch-review-empty',
    totalId: 'batch-review-total',
    emptyMessage: 'Nenhuma linha aguardando revisão neste lote.',
    color: '#d7a643',
  });
}

function renderPipeline(batch) {
  const stagingReady = batch.qtd_linhas_staging > 0;
  const persisted = Boolean(batch.persistido_em);
  const stages = [
    ['step-raw', true],
    ['step-staging', stagingReady],
    ['step-core', persisted],
  ];
  for (const [id, complete] of stages) {
    byId(id).classList.toggle('is-done', complete && id !== (state.activeBatchLayer === 'raw' ? 'step-raw' : ''));
    byId(id).classList.toggle('is-current',
      id === (state.activeBatchLayer === 'raw' ? 'step-raw'
        : state.activeBatchLayer === 'staging' ? 'step-staging' : 'step-core'));
  }
  byId('connector-raw').classList.toggle('is-done', stagingReady);
  byId('connector-staging').classList.toggle('is-done', persisted);
}

function renderBatchList() {
  byId('batch-count').textContent = String(state.batches.length);
  const list = byId('batch-list');
  if (!state.batches.length) {
    list.innerHTML = '<div class="empty-state">Nenhum lote carregado.</div>';
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const batch of state.batches) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `batch-item${batch.id_lote === state.activeBatchId ? ' is-selected' : ''}`;
    const title = document.createElement('span');
    title.className = 'batch-item-title';
    title.textContent = batch.nome_arquivo;
    const meta = document.createElement('span');
    meta.className = 'batch-item-meta';
    const type = document.createElement('span');
    type.textContent = batch.tipo_arquivo;
    const count = document.createElement('span');
    count.textContent = `${batch.qtd_linhas_raw} linhas`;
    meta.append(type, count);
    button.append(title, meta);
    button.addEventListener('click', () => selectBatch(batch.id_lote));
    fragment.append(button);
  }
  list.replaceChildren(fragment);
}

async function refreshBatches() {
  const result = await request('/api/ingestions');
  state.batches = result.lotes;
  renderBatchList();
}

async function selectBatch(batchId, layer = null) {
  const nextBatchId = Number(batchId);
  if (state.activeBatchId !== nextBatchId) {
    window.clearTimeout(state.batchTable.filterTimer);
    state.batchTable.columns = [];
    state.batchTable.filters = {};
    state.batchTable.offset = 0;
  }
  state.activeBatchId = nextBatchId;
  const requestedLayer = layer ?? 'raw';
  const requestId = ++state.batchTable.requestId;
  const params = new URLSearchParams({
    layer: requestedLayer,
    limit: String(requestedLayer === 'staging' ? state.batchTable.pageSize : 100),
    offset: String(requestedLayer === 'staging' ? state.batchTable.offset : 0),
  });
  if (requestedLayer === 'staging' && Object.keys(state.batchTable.filters).length) {
    params.set('filters', JSON.stringify(state.batchTable.filters));
  }
  const result = await request(`/api/ingestions/${nextBatchId}?${params}`);
  if (requestId !== state.batchTable.requestId) return;
  if (!layer && result.lote.qtd_linhas_staging) return selectBatch(batchId, 'staging');
  state.activeBatchLayer = requestedLayer;
  renderBatch(result);
  renderBatchList();
}

function renderGridSummary(result) {
  const totalGeral = result.totalGeral ?? result.total;
  const hasFilters = result.camada === 'staging' && Object.keys(state.batchTable.filters).length > 0;
  byId('grid-caption').textContent = hasFilters
    ? `${formatNumber(result.total)} resultados filtrados de ${formatNumber(totalGeral)} · exibindo ${result.linhas.length}`
    : `${formatNumber(totalGeral)} registros · exibindo ${result.linhas.length}`;
}

function renderStagingControls(result) {
  const controls = byId('staging-controls');
  controls.hidden = result.camada !== 'staging';
  if (controls.hidden) return;

  const total = result.total;
  const pageCount = Math.ceil(total / state.batchTable.pageSize);
  const currentPage = total ? Math.floor(state.batchTable.offset / state.batchTable.pageSize) + 1 : 0;
  byId('staging-page-size').value = String(state.batchTable.pageSize);
  byId('staging-page-label').textContent = total
    ? `Página ${currentPage} de ${pageCount}`
    : 'Sem resultados';
  byId('staging-previous').disabled = state.batchTable.offset === 0;
  byId('staging-next').disabled = state.batchTable.offset + result.linhas.length >= total;
}

async function loadStagingPage() {
  if (!state.activeBatchId || state.activeBatchLayer !== 'staging') return;
  const requestId = ++state.batchTable.requestId;
  const params = new URLSearchParams({
    layer: 'staging',
    limit: String(state.batchTable.pageSize),
    offset: String(state.batchTable.offset),
    rowsOnly: 'true',
  });
  if (Object.keys(state.batchTable.filters).length) {
    params.set('filters', JSON.stringify(state.batchTable.filters));
  }

  const result = await request(`/api/ingestions/${state.activeBatchId}?${params}`);
  if (requestId !== state.batchTable.requestId || state.activeBatchLayer !== 'staging') return;
  renderGridSummary(result);
  renderStagingControls(result);
  renderStagingTable(byId('batch-grid'), result.linhas);
}

function updateStagingFilter(field, debounce = false) {
  const key = field.dataset.columnFilter;
  const value = field.value.trim();
  if (value) state.batchTable.filters[key] = value;
  else delete state.batchTable.filters[key];
  state.batchTable.offset = 0;

  window.clearTimeout(state.batchTable.filterTimer);
  if (debounce) {
    state.batchTable.filterTimer = window.setTimeout(() => {
      loadStagingPage().catch((error) => showToast(error.message, true));
    }, 250);
  } else {
    loadStagingPage().catch((error) => showToast(error.message, true));
  }
}

function bindStagingTable() {
  const grid = byId('batch-grid');
  grid.addEventListener('input', (event) => {
    if (event.target.matches('input[data-column-filter]')) updateStagingFilter(event.target, true);
  });
  grid.addEventListener('change', (event) => {
    if (event.target.matches('select[data-column-filter]')) updateStagingFilter(event.target);
  });
  byId('staging-page-size').addEventListener('change', (event) => {
    state.batchTable.pageSize = Number(event.target.value);
    state.batchTable.offset = 0;
    loadStagingPage().catch((error) => showToast(error.message, true));
  });
  byId('staging-previous').addEventListener('click', () => {
    state.batchTable.offset = Math.max(0, state.batchTable.offset - state.batchTable.pageSize);
    loadStagingPage().catch((error) => showToast(error.message, true));
  });
  byId('staging-next').addEventListener('click', () => {
    state.batchTable.offset += state.batchTable.pageSize;
    loadStagingPage().catch((error) => showToast(error.message, true));
  });
}

function renderBatch(result) {
  const { lote: batch, linhas, total } = result;
  byId('batch-panel').hidden = false;
  byId('batch-title').textContent = batch.nome_arquivo;
  byId('batch-type').textContent = `${batch.tipo_arquivo} · lote ${batch.id_lote}`;
  byId('grid-title').textContent = `Tabela ${result.camada}`;
  renderGridSummary(result);
  renderStagingControls(result);
  renderStats(batch);
  renderBatchErrors(batch, result.camada);
  renderPipeline(batch);

  const actions = [];
  if (result.camada === 'raw' && !batch.qtd_linhas_staging) {
    actions.push({ label: 'Enviar para staging', icon: '↘', action: () => sendToStaging(batch.id_lote) });
  }
  if (result.camada === 'staging' && batch.qtd_linhas_staging) {
    actions.push({ label: 'Ver raw', icon: '↖', action: () => selectBatch(batch.id_lote, 'raw') });
    actions.push({ label: 'Persistir dados válidos', icon: '✓', primary: true, action: () => persistCore(batch.id_lote) });
  }
  if (result.camada === 'raw' && batch.qtd_linhas_staging) {
    actions.push({ label: 'Ver staging', icon: '↘', action: () => selectBatch(batch.id_lote, 'staging') });
  }
  if (['CONCLUIDO', 'CONCLUIDO_COM_ERROS'].includes(batch.status_lote)
      && state.activeBatchLayer === 'staging') {
    actions.push({ label: 'Ver raw', icon: '↖', action: () => selectBatch(batch.id_lote, 'raw') });
  }
  byId('batch-actions').replaceChildren(...actions.map((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `button ${item.primary ? 'button-primary' : 'button-secondary'}`;
    button.innerHTML = `<span class="button-icon" aria-hidden="true">${item.icon}</span>${item.label}`;
    button.addEventListener('click', item.action);
    return button;
  }));

  if (result.camada === 'raw') renderRawTable(byId('batch-grid'), linhas);
  else renderStagingTable(byId('batch-grid'), linhas);
}

async function sendToStaging(batchId) {
  try {
    await request(`/api/ingestions/${batchId}/stage`, { method: 'POST' });
    state.activeBatchLayer = 'staging';
    await refreshBatches();
    await selectBatch(batchId, 'staging');
    showToast('Dados enviados para staging. Revise as validações antes de persistir.');
  } catch (error) {
    showToast(error.message, true);
  }
}

async function persistCore(batchId) {
  try {
    const result = await request(`/api/ingestions/${batchId}/persist`, { method: 'POST' });
    state.activeBatchLayer = 'core';
    await refreshBatches();
    await selectBatch(batchId, 'staging');
    state.activeBatchLayer = 'core';
    renderPipeline(result.lote);
    showToast(`${result.persistidas} linha(s) persistida(s); ${result.revisar} aguardando correção ou dependências.`);
    await refreshAnalysisOptions();
  } catch (error) {
    showToast(error.message, true);
  }
}

function selectedValues(select) {
  return [...select.selectedOptions].map((option) => option.value).filter(Boolean);
}

function setOptions(select, rows, valueKey, labelBuilder, placeholder = 'Todos', selectedValue = '') {
  const options = [new Option(placeholder, '')];
  for (const row of rows) options.push(new Option(labelBuilder(row), String(row[valueKey])));
  select.replaceChildren(...options);
  if (selectedValue && [...select.options].some((option) => option.value === selectedValue)) {
    select.value = selectedValue;
  }
}

function filterDefaultLabel(key) {
  return {
    setor: 'Todos os setores',
    subsetor: 'Todos os subsetores',
    segmento: 'Todos os segmentos',
    companyId: 'Selecione uma empresa',
    companyIds: 'Selecione empresas',
    accountCode: 'Selecione uma conta',
    grupoDfp: 'Consolidado',
    tipoPeriodo: 'Selecione um tipo',
  }[key] ?? 'Selecione';
}

function updateFilterTriggers(panel) {
  for (const control of panel.querySelectorAll('select[data-filter]')) {
    const key = control.dataset.filter;
    const trigger = panel.querySelector(`[data-picker-trigger="${key}"]`);
    if (!trigger) continue;

    const label = trigger.closest('.filter-field').querySelector('span');
    trigger.removeAttribute('aria-labelledby');
    const selected = control.multiple
      ? [...control.selectedOptions]
      : control.value ? [control.selectedOptions[0]].filter(Boolean) : [];
    const summary = selected.length > 1
      ? `${selected.length} selecionados`
      : selected[0]?.textContent ?? filterDefaultLabel(key);
    trigger.textContent = summary;
    trigger.disabled = control.disabled;
    trigger.title = summary;
    trigger.setAttribute('aria-label', `${label.textContent.trim()}: ${summary}`);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', 'item-picker');
    trigger.setAttribute('aria-expanded', String(
      state.activePicker?.trigger === trigger && byId('item-picker').open,
    ));

    const isDefault = key === 'grupoDfp' && control.value === 'CONSOLIDADO';
    const active = selected.length > 0 && !isDefault;
    control.closest('.filter-field')?.classList.toggle('has-value', active);
  }
}

function renderPickerOptions() {
  const active = state.activePicker;
  if (!active) return;

  const container = byId('item-picker').querySelector('[data-picker-options]');
  const search = byId('item-picker').querySelector('[data-picker-search]').value
    .trim().toLocaleLowerCase('pt-BR');
  const fragment = document.createDocumentFragment();
  for (const option of active.options) {
    const row = document.createElement('label');
    row.className = 'picker-option';
    const input = document.createElement('input');
    input.type = active.multiple ? 'checkbox' : 'radio';
    input.name = 'picker-selection';
    input.value = option.value;
    input.checked = active.draft.includes(option.value);
    row.classList.toggle('is-selected', input.checked);
    const label = document.createElement('span');
    label.textContent = option.label;
    row.append(input, label);
    row.hidden = Boolean(search) && !option.label.toLocaleLowerCase('pt-BR').includes(search);
    fragment.append(row);
  }
  container.replaceChildren(fragment);
  const visibleCount = container.querySelectorAll('.picker-option:not([hidden])').length;
  byId('item-picker').querySelector('[data-picker-empty]').hidden = visibleCount > 0;
  const count = active.draft.length;
  byId('item-picker').querySelector('[data-picker-count]').textContent =
    `${count} ${count === 1 ? 'item selecionado' : 'itens selecionados'}`;
  byId('item-picker').querySelector('[data-picker-clear]').disabled = count === 0;
}

function updatePickerSelection() {
  const active = state.activePicker;
  if (!active) return;
  for (const row of byId('item-picker').querySelectorAll('.picker-option')) {
    const input = row.querySelector('input');
    input.checked = active.draft.includes(input.value);
    row.classList.toggle('is-selected', input.checked);
  }
  const count = active.draft.length;
  byId('item-picker').querySelector('[data-picker-count]').textContent =
    `${count} ${count === 1 ? 'item selecionado' : 'itens selecionados'}`;
  byId('item-picker').querySelector('[data-picker-clear]').disabled = count === 0;
}

function openPicker(panel, trigger) {
  const key = trigger.dataset.pickerTrigger;
  const control = panel.querySelector(`select[data-filter="${key}"]`);
  if (!control || control.disabled) return;

  const dialog = byId('item-picker');
  const options = [...control.options]
    .filter((option) => option.value)
    .map((option) => ({ value: option.value, label: option.textContent }));
  const title = trigger.closest('.filter-field').querySelector('span').textContent.trim();
  state.activePicker = {
    control,
    draft: control.multiple ? selectedValues(control) : control.value ? [control.value] : [],
    multiple: control.multiple,
    options,
    panel,
    trigger,
  };
  dialog.querySelector('#item-picker-title').textContent = `Selecionar ${title.toLocaleLowerCase('pt-BR')}`;
  dialog.querySelector('[data-picker-search]').value = '';
  const selectAll = dialog.querySelector('[data-picker-select-all]');
  selectAll.disabled = !control.multiple || options.length === 0;
  selectAll.title = control.multiple ? '' : 'Este filtro permite selecionar um item por vez.';
  dialog.querySelector('[data-picker-clear]').disabled = state.activePicker.draft.length === 0;
  renderPickerOptions();
  dialog.showModal();
  trigger.setAttribute('aria-expanded', 'true');
  dialog.querySelector('[data-picker-search]').focus();
}

function bindPicker() {
  const dialog = byId('item-picker');
  for (const panel of document.querySelectorAll('.filter-panel')) {
    panel.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-picker-trigger]');
      if (trigger) openPicker(panel, trigger);
    });
  }
  dialog.querySelector('[data-picker-search]').addEventListener('input', renderPickerOptions);
  dialog.querySelector('[data-picker-options]').addEventListener('change', (event) => {
    const active = state.activePicker;
    if (!active || !event.target.matches('input')) return;
    if (active.multiple) {
      active.draft = event.target.checked
        ? [...new Set([...active.draft, event.target.value])]
        : active.draft.filter((value) => value !== event.target.value);
    } else {
      active.draft = event.target.checked ? [event.target.value] : [];
    }
    updatePickerSelection();
  });
  dialog.querySelector('[data-picker-select-all]').addEventListener('click', () => {
    const active = state.activePicker;
    if (!active?.multiple) return;
    active.draft = active.options.map((option) => option.value);
    updatePickerSelection();
  });
  dialog.querySelector('[data-picker-clear]').addEventListener('click', () => {
    if (!state.activePicker) return;
    state.activePicker.draft = [];
    updatePickerSelection();
  });
  const closePicker = () => dialog.close();
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !state.activePicker || !dialog.open) return;
    event.preventDefault();
    closePicker();
  }, true);
  dialog.querySelector('[data-picker-close]').addEventListener('click', closePicker);
  dialog.querySelector('[data-picker-cancel]').addEventListener('click', closePicker);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closePicker();
  });
  dialog.addEventListener('close', () => {
    if (state.activePicker) {
      state.activePicker.trigger.setAttribute('aria-expanded', 'false');
      state.activePicker = null;
    }
  });
  dialog.querySelector('[data-picker-apply]').addEventListener('click', () => {
    const active = state.activePicker;
    if (!active) return;
    const { control, draft, multiple, panel } = active;
    if (multiple) {
      for (const option of control.options) option.selected = draft.includes(option.value);
    } else {
      control.value = draft[0] ?? '';
    }
    updateFilterTriggers(panel);
    dialog.close();
    control.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function filterValues(panel) {
  const result = {};
  for (const control of panel.querySelectorAll('[data-filter]')) {
    const key = control.dataset.filter;
    result[key] = control.type === 'checkbox'
      ? control.checked
      : control.multiple ? selectedValues(control) : control.value;
  }
  return result;
}

async function loadOptions(panel) {
  const mode = panel.dataset.mode;
  const filters = filterValues(panel);
  const query = new URLSearchParams({ mode });
  for (const key of ['setor', 'subsetor', 'segmento', 'companyId', 'tipoPeriodo', 'grupoDfp']) {
    if (filters[key]) query.set(key, filters[key]);
  }
  if (filters.includeDetails) query.set('includeDetails', 'true');
  const options = await request(`/api/options?${query}`);
  const sector = panel.querySelector('[data-filter="setor"]');
  const subsector = panel.querySelector('[data-filter="subsetor"]');
  const segment = panel.querySelector('[data-filter="segmento"]');
  setOptions(sector, [...new Set(options.hierarchy.map((row) => row.setor))]
    .map((nome_setor) => ({ nome_setor })), 'nome_setor', (row) => row.nome_setor,
  'Todos os setores', filters.setor);
  setOptions(subsector, [...new Set(options.hierarchy
    .filter((row) => !filters.setor || row.setor === filters.setor)
    .map((row) => row.subsetor).filter(Boolean))]
    .map((nome_subsetor) => ({ nome_subsetor })), 'nome_subsetor', (row) => row.nome_subsetor,
  'Todos os subsetores', filters.subsetor);
  setOptions(segment, [...new Set(options.hierarchy
    .filter((row) => (!filters.setor || row.setor === filters.setor)
      && (!filters.subsetor || row.subsetor === filters.subsetor))
    .map((row) => row.segmento).filter(Boolean))]
    .map((nome_segmento) => ({ nome_segmento })), 'nome_segmento', (row) => row.nome_segmento,
  'Todos os segmentos', filters.segmento);

  const companySelect = panel.querySelector('[data-filter="companyId"], [data-filter="companyIds"]');
  if (companySelect) {
    const previous = companySelect.multiple ? filters.companyIds : filters.companyId;
    const companyOptions = options.companies.map((row) => ({
      id_empresa: row.id_empresa,
      label: `${row.denom_cia} (${row.codigo_negociacao || row.cnpj_cia})`,
    }));
    setOptions(companySelect, companyOptions, 'id_empresa', (row) => row.label,
      companySelect.multiple ? '' : 'Selecione uma empresa',
      companySelect.multiple ? '' : previous);
    if (companySelect.multiple && previous.length) {
      for (const option of companySelect.options) option.selected = previous.includes(option.value);
    }
  }

  const periodType = panel.querySelector('[data-filter="tipoPeriodo"]');
  setOptions(periodType, options.periodTypes.map((tipo_periodo) => ({ tipo_periodo })),
    'tipo_periodo', (row) => ({
      ANUAL: 'Anual',
      TRIMESTRAL: 'Trimestral',
      TRIMESTRAL_ACUMULADO: 'Trimestral acumulado',
    })[row.tipo_periodo] ?? row.tipo_periodo,
    'Selecione um tipo', filters.tipoPeriodo);

  const group = panel.querySelector('[data-filter="grupoDfp"]');
  if (group && options.groups.length) {
    const groupLabels = { CONSOLIDADO: 'Consolidado', INDIVIDUAL: 'Individual' };
    setOptions(group, options.groups.map((grupo_dfp) => ({ grupo_dfp })), 'grupo_dfp',
      (row) => groupLabels[row.grupo_dfp] ?? row.grupo_dfp,
      'Selecione', filters.grupoDfp || 'CONSOLIDADO');
  }

  const account = panel.querySelector('[data-filter="accountCode"]');
  const hasAccountOwner = mode === 'individual'
    ? Boolean(filters.companyId)
    : Boolean(filters.segmento);
  account.disabled = !hasAccountOwner;
  setOptions(account, options.accounts, 'cd_conta',
    (row) => `${row.cd_conta} · ${row.descricao}`,
    'Selecione uma conta', filters.accountCode);

  updateComparativeControls(panel);
  updateFilterSummary(panel);
  updateFilterTriggers(panel);
}

function updateFilterSummary(panel) {
  const controls = [...panel.querySelectorAll('[data-filter]')];
  const count = controls.reduce((total, control) => {
    if (control.dataset.filter === 'axisSecondary'
      || (control.dataset.filter === 'grupoDfp' && control.value === 'CONSOLIDADO')) return total;
    if (control.type === 'checkbox') return total + Number(control.checked);
    return total + (control.multiple ? selectedValues(control).length : Number(Boolean(control.value)));
  }, 0);
  for (const control of controls) {
    const active = control.type === 'checkbox'
      ? control.checked
      : control.multiple ? selectedValues(control).length > 0 : Boolean(control.value);
    if (control.type !== 'select-one' && control.type !== 'select-multiple') {
      control.closest('.filter-field')?.classList.toggle('has-value', active);
    }
  }
  const output = panel.querySelector('[data-filter-count]');
  output.textContent = `${count} ${count === 1 ? 'critério ativo' : 'critérios ativos'}`;
}

function updateComparativeControls(panel) {
  if (panel.dataset.mode !== 'comparative') return;
  const companies = selectedValues(panel.querySelector('[data-filter="companyIds"]'));
  const toggle = panel.querySelector('[data-filter="axisSecondary"]');
  toggle.disabled = companies.length !== 2;
  if (companies.length !== 2) toggle.checked = false;
  byId('company-hint').textContent = companies.length < 2
    ? 'Selecione pelo menos duas empresas.'
    : companies.length === 2
      ? 'Eixo secundário disponível para duas empresas.'
      : 'Mais de duas empresas: eixo único.';
}

async function refreshAnalysisOptions() {
  for (const panel of document.querySelectorAll('.filter-panel')) {
    await loadOptions(panel);
  }
}

function analysisQuery(panel) {
  const values = filterValues(panel);
  const query = new URLSearchParams();
  const companies = panel.dataset.mode === 'individual'
    ? values.companyId ? [values.companyId] : []
    : values.companyIds;
  if (companies.length) query.set('companyIds', companies.join(','));
  for (const key of [
    'setor', 'subsetor', 'segmento', 'accountCode', 'tipoPeriodo', 'grupoDfp',
    'periodStart', 'periodEnd',
  ]) {
    if (values[key]) query.set(key, values[key]);
  }
  if (values.includeDetails) query.set('includeDetails', 'true');
  if (values.axisSecondary) query.set('axisSecondary', 'true');
  return { values, query };
}

function chartLine(mode, result, axisSecondary) {
  const panel = byId(`view-${mode}`);
  const canvas = panel.querySelector('.line-canvas canvas');
  const currencyLabel = result.moeda ? ` ${result.moeda}` : '';
  const pointsBySeries = result.series.map((series) =>
    new Map(series.data.map((point) => [point.x, point])));
  const periods = [...new Map(result.series.flatMap((series) =>
    series.data.map((point) => [point.x, point.periodo])))]
    .sort(([left], [right]) => left.localeCompare(right));
  const datasets = result.series.map((series, index) => ({
    label: series.label,
    data: periods.map(([period]) => pointsBySeries[index].get(period)?.y ?? null),
    borderColor: palette[index % palette.length],
    backgroundColor: palette[index % palette.length],
    borderWidth: 2.5,
    pointRadius: 2.5,
    pointHoverRadius: 5,
    tension: 0.26,
    yAxisID: axisSecondary && index === 1 ? 'y1' : 'y',
  }));
  const labels = periods.map(([, label]) => label);
  state.charts[mode].line?.destroy();
  state.charts[mode].line = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 18, color: '#53665c', font: { family: 'DM Sans', size: 11 } } },
        tooltip: {
          padding: 10,
          titleFont: { family: 'DM Sans', size: 12, weight: '600' },
          bodyFont: { family: 'DM Sans', size: 11 },
          callbacks: { label: (context) => `${context.dataset.label}: ${formatNumber(context.parsed.y)}${currencyLabel}` },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#829087', maxRotation: 0, font: { family: 'DM Mono', size: 9 } } },
        y: { beginAtZero: false, grid: { color: '#edf1ee' }, ticks: { color: '#829087', callback: (value) => compact(value), font: { family: 'DM Mono', size: 9 } } },
        ...(axisSecondary ? { y1: { position: 'right', beginAtZero: false, grid: { drawOnChartArea: false }, ticks: { color: palette[1], callback: (value) => compact(value), font: { family: 'DM Mono', size: 9 } } } } : {}),
      },
    },
  });
}

function compact(value) {
  const number = Number(value);
  if (Math.abs(number) >= 1_000_000_000) return `${(number / 1_000_000_000).toFixed(1)} bi`;
  if (Math.abs(number) >= 1_000_000) return `${(number / 1_000_000).toFixed(1)} mi`;
  if (Math.abs(number) >= 1_000) return `${(number / 1_000).toFixed(1)} mil`;
  return formatNumber(number);
}

function updateCompanyFilters(mode, result) {
  if (mode !== 'comparative') return;
  const panel = byId(`view-${mode}`);
  const companies = new Map(result.series.map((series) => [series.idEmpresa, series.label]));
  for (const row of result.barras) companies.set(row.idEmpresa, row.empresa);
  const options = [...companies.entries()].sort(([left], [right]) => left - right);
  for (const select of panel.querySelectorAll('[data-company-filter]')) {
    const previousValue = select.value;
    select.replaceChildren(new Option('Todas as empresas', ''));
    for (const [id, label] of options) select.add(new Option(label, String(id)));
    select.value = options.some(([id]) => String(id) === previousValue) ? previousValue : '';
  }
}

function selectedCompanyRows(panel, rows, filterKey) {
  const select = panel.querySelector(`[data-company-filter="${filterKey}"]`);
  if (!select?.value) return rows;
  return rows.filter((row) => row.idEmpresa === Number(select.value));
}

function companyColor(index) {
  if (index < accountPalette.length) return accountPalette[index];
  return `hsl(${(index * 137.508) % 360} 48% 43%)`;
}

function chartBars(mode, result) {
  const panel = byId(`view-${mode}`);
  const canvas = panel.querySelector('.bar-canvas canvas');
  const canvasPanel = panel.querySelector('.bar-canvas');
  const empty = panel.querySelector('[data-bar-empty]');
  const currencyLabel = result.moeda ? ` ${result.moeda}` : '';
  const companyIds = [...new Set([
    ...result.series.map((series) => series.idEmpresa),
    ...result.barras.map((row) => row.idEmpresa),
  ])].sort((left, right) => left - right);
  const companyIndexes = new Map(companyIds.map((id, index) => [id, index]));
  const bars = [...selectedCompanyRows(panel, result.barras, 'bar')]
    .sort((left, right) => Math.abs(right.valorNormalizado) - Math.abs(left.valorNormalizado)
      || left.cdConta.localeCompare(right.cdConta, 'pt-BR', { numeric: true })
      || left.empresa.localeCompare(right.empresa, 'pt-BR'))
    .slice(0, 12);
  state.charts[mode].bar?.destroy();
  canvasPanel.hidden = bars.length === 0;
  empty.hidden = bars.length > 0;
  if (!bars.length) {
    empty.textContent = 'Nenhuma conta disponível para o período e empresa selecionados.';
    state.charts[mode].bar = null;
    return;
  }
  const labels = bars.map((row) => mode === 'comparative'
    ? `${row.cdConta} · ${row.empresa}`
    : `${row.cdConta} · ${row.descricao}`);
  const values = bars.map((row) => row.valorNormalizado);
  const colors = bars.map((row) => companyColor(companyIndexes.get(row.idEmpresa) ?? 0));
  state.charts[mode].bar = new Chart(canvas, {
    type: 'bar',
    data: { labels, datasets: [{ data: values, backgroundColor: colors, borderRadius: 4, barThickness: 17, maxBarThickness: 22 }] },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          padding: 10,
          bodyFont: { family: 'DM Sans', size: 11 },
          callbacks: {
            title: (items) => labels[items[0]?.dataIndex] ?? '',
            label: (context) => `${formatNumber(context.parsed.x)}${currencyLabel}`,
          },
        },
      },
      scales: {
        x: { grid: { color: '#edf1ee' }, ticks: { color: '#829087', callback: compact, font: { family: 'DM Mono', size: 9 } } },
        y: {
          grid: { display: false },
          ticks: {
            color: '#53665c',
            autoSkip: false,
            font: { family: 'DM Sans', size: 10 },
            callback(value) {
              const label = this.getLabelForValue(value);
              return label.length > 30 ? `${label.slice(0, 27)}…` : label;
            },
          },
        },
      },
    },
  });
}

function chartAccountDonut(mode, result, operation, key) {
  const panel = byId(`view-${mode}`);
  const canvasPanel = panel.querySelector(`[data-pie-canvas="${key}"]`);
  const canvas = canvasPanel.querySelector('canvas');
  const empty = panel.querySelector(`[data-pie-empty="${key}"]`);
  const legend = panel.querySelector(`[data-pie-legend="${key}"]`);
  const currencyLabel = result.moeda ? ` ${result.moeda}` : '';
  const selectedRows = selectedCompanyRows(panel, result.barras, 'pie');
  const accountTotals = new Map();
  for (const row of selectedRows) {
    if (row.operacao !== operation) continue;
    const value = Math.abs(Number(row.valorNormalizado));
    if (!Number.isFinite(value) || value === 0) continue;
    const account = accountTotals.get(row.cdConta) ?? {
      cdConta: row.cdConta,
      descricao: row.descricao,
      valorNormalizado: 0,
    };
    account.valorNormalizado += value;
    accountTotals.set(row.cdConta, account);
  }
  const accounts = [...accountTotals.values()]
    .sort((left, right) => right.valorNormalizado - left.valorNormalizado);
  const labels = accounts.map((row) => row.descricao
    ? `${row.cdConta} · ${row.descricao}`
    : row.cdConta);
  state.charts[mode][key]?.destroy();
  canvasPanel.hidden = accounts.length === 0;
  empty.hidden = accounts.length > 0;
  if (!accounts.length) {
    empty.textContent = `Nenhuma conta com operação ${operation} no último período.`;
    legend.replaceChildren();
    legend.hidden = true;
    state.charts[mode][key] = null;
    return;
  }

  const colors = accounts.map((_, index) => accountPalette[index % accountPalette.length]);
  const chart = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: accounts.map((row) => row.valorNormalizado),
        backgroundColor: colors,
        borderColor: '#ffffff',
        borderWidth: 2,
        hoverOffset: 7,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '48%',
      plugins: {
        legend: { display: false },
        tooltip: {
          padding: 10,
          bodyFont: { family: 'DM Sans', size: 11 },
          callbacks: {
            title: (items) => labels[items[0]?.dataIndex] ?? '',
            label: (context) => `${operation} · ${formatNumber(context.parsed)}${currencyLabel}`,
          },
        },
      },
    },
  });
  state.charts[mode][key] = chart;
  renderImpactLegend(legend, chart, accounts, labels, colors, currencyLabel);
}

function chartAccountDonuts(mode, result) {
  chartAccountDonut(mode, result, '(+)', 'gains');
  chartAccountDonut(mode, result, '(-)', 'expenses');
}

function renderImpactLegend(container, chart, rows, labels, colors, currencyLabel) {
  const items = rows.map((row, index) => {
    const button = document.createElement('button');
    button.className = 'impact-chart-legend-item';
    button.type = 'button';
    button.setAttribute('aria-pressed', 'true');
    button.title = `${labels[index]} · ${formatNumber(Math.abs(row.valorNormalizado))}${currencyLabel}`;

    const swatch = document.createElement('span');
    swatch.className = 'impact-chart-legend-swatch';
    swatch.style.backgroundColor = colors[index];
    swatch.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'impact-chart-legend-label';
    label.textContent = labels[index];

    const value = document.createElement('span');
    value.className = 'impact-chart-legend-value';
    value.textContent = `${formatNumber(Math.abs(row.valorNormalizado))}${currencyLabel}`;

    button.append(swatch, label, value);
    button.addEventListener('click', () => {
      chart.toggleDataVisibility(index);
      chart.update();
      const visible = chart.getDataVisibility(index);
      button.setAttribute('aria-pressed', String(visible));
      button.classList.toggle('is-hidden', !visible);
    });
    return button;
  });
  container.replaceChildren(...items);
  container.hidden = items.length === 0;
}

function renderAnalysisTable(container, rows) {
  const mode = container.closest('[role="tabpanel"]')?.id === 'view-comparative'
    ? 'comparative'
    : 'individual';
  const headers = analysisHeaders
    .filter(([key]) => mode !== 'comparative' || key !== 'operacao_empresa')
    .filter(([key]) => mode !== 'individual' || key !== 'operacao_segmento')
    .map(([key, label]) => ({ key, label }));
  const normalizedRows = rows.map((row) => ({
    ...row,
    operacao: mode === 'individual' ? row.operacao_empresa : row.operacao_segmento,
  }));
  container.replaceChildren(makeTable(
    headers,
    normalizedRows,
    {
      formatValue: (key, value) => {
        if (['dt_ini_exerc', 'dt_fim_exerc', 'dt_refer'].includes(key) && value) return formatDate(value);
        if (key === 'vl_conta' && value !== null && value !== '') return formatNumber(value);
        return null;
      },
    },
  ));
}

function uniqueSeriesPoints(series) {
  const pointsByPeriod = new Map();
  for (const point of series?.data ?? []) {
    pointsByPeriod.set(point.periodo || point.x, point);
  }
  return [...pointsByPeriod.values()].sort((left, right) => left.x.localeCompare(right.x));
}

function kpiCard(label, value, detail, { trend = null, exactValue = '' } = {}) {
  const card = document.createElement('article');
  card.className = `kpi-card${trend === null ? '' : trend >= 0 ? ' is-positive' : ' is-negative'}`;
  const labelNode = document.createElement('span');
  labelNode.className = 'kpi-label';
  labelNode.textContent = label;
  const valueNode = document.createElement('strong');
  valueNode.className = 'kpi-value';
  valueNode.textContent = value;
  if (exactValue) valueNode.title = exactValue;
  const detailNode = document.createElement('span');
  detailNode.className = 'kpi-detail';
  detailNode.textContent = detail;
  card.append(labelNode, valueNode, detailNode);
  return card;
}

function formattedKpiValue(value, currency) {
  return value == null ? '—' : `${compact(value)} ${currency ?? ''}`.trim();
}

function markAnalysisDirty(panel) {
  const mode = panel.dataset.mode;
  const hasPreviousAnalysis = Boolean(state.analysisParams[mode]);
  const status = panel.querySelector('[data-analysis-status]');
  status.textContent = hasPreviousAnalysis
    ? 'Filtros alterados · gere novamente para atualizar os resultados.'
    : 'Ajuste os filtros e gere uma análise.';
  status.classList.toggle('is-stale', hasPreviousAnalysis);
  byId(`view-${mode}`).querySelector('.analysis-results').classList.toggle('is-stale', hasPreviousAnalysis);
  for (const button of byId(`view-${mode}`).querySelectorAll('.export-actions .button')) {
    button.disabled = hasPreviousAnalysis;
  }
  updateFilterSummary(panel);
}

function renderKpis(mode, result) {
  const container = byId(`view-${mode}`).querySelector('[data-kpis]');
  const currency = result.moeda;

  if (mode === 'comparative') {
    const cards = result.series.map((series) => {
      const points = uniqueSeriesPoints(series);
      const latest = points.at(-1);
      const previous = points.at(-2);
      const variation = latest && previous && previous.y !== 0
        ? ((latest.y - previous.y) / Math.abs(previous.y)) * 100
        : null;
      const detail = [
        latest ? formatDate(latest.x) : 'Sem observações no período',
        variation === null ? null : `${variation > 0 ? '+' : ''}${formatNumber(variation)}% vs. período anterior`,
      ].filter(Boolean).join(' · ');
      return kpiCard(series.label, formattedKpiValue(latest?.y, currency), detail, {
        trend: variation,
        exactValue: latest ? `${formatNumber(latest.y)} ${currency ?? ''}`.trim() : '',
      });
    });
    if (!cards.length) cards.push(kpiCard('Empresas selecionadas', '—', 'Nenhuma observação encontrada.'));
    container.replaceChildren(...cards);
    return;
  }

  const points = uniqueSeriesPoints(result.series[0]);
  const latest = points.at(-1);
  const previous = points.at(-2);
  const variation = latest && previous && previous.y !== 0
    ? ((latest.y - previous.y) / Math.abs(previous.y)) * 100
    : null;
  const latestValue = formattedKpiValue(latest?.y, currency);
  const variationText = variation === null
    ? 'Sem base comparativa'
    : `${variation > 0 ? '+' : ''}${formatNumber(variation)}%`;
  const variationDetail = variation === null
    ? 'Necessário um período anterior com valor diferente de zero'
    : `vs. ${previous.periodo}`;
  container.replaceChildren(
    kpiCard('Valor mais recente', latestValue,
      latest ? latest.periodo : 'Nenhuma observação encontrada.', {
        exactValue: latest ? `${formatNumber(latest.y)} ${currency ?? ''}`.trim() : '',
      }),
    kpiCard('Variação entre períodos', variationText, variationDetail, { trend: variation }),
    kpiCard('Períodos observados', formatNumber(points.length), 'Na série histórica da conta'),
    kpiCard('Registros no recorte', formatNumber(result.linhas.length), 'Inclui todas as contas do período'),
  );
}

async function runAnalysis(panel) {
  const mode = panel.dataset.mode;
  const { values, query } = analysisQuery(panel);
  const button = panel.querySelector('.run-analysis');
  const status = panel.querySelector('[data-analysis-status]');
  button.disabled = true;
  button.classList.add('is-loading');
  status.textContent = 'Consultando a base financeira...';
  status.classList.remove('is-stale', 'is-error');
  try {
    const result = await request(`/api/analysis/${mode}?${query}`);
    state.analysisResults[mode] = result;
    const resultsPanel = byId(`view-${mode}`).querySelector('.analysis-results');
    const empty = byId(`view-${mode}`).querySelector('.analysis-empty');
    resultsPanel.hidden = false;
    empty.hidden = true;
    chartLine(mode, result, Boolean(values.axisSecondary));
    updateCompanyFilters(mode, result);
    chartBars(mode, result);
    chartAccountDonuts(mode, result);
    renderKpis(mode, result);
    byId(`view-${mode}`).querySelector('[data-chart-currency]').textContent = result.moeda ?? 'Sem dados';
    byId(`view-${mode}`).querySelector('[data-chart-period]').textContent = result.dataBarras ? formatDate(result.dataBarras) : 'Sem dados';
    const visibleRows = result.linhasVisao ?? result.linhas;
    byId(`view-${mode}`).querySelector('[data-analysis-table-title]').textContent =
      values.includeDetails ? 'Detalhamento das contas' : 'Contas principais';
    byId(`view-${mode}`).querySelector('[data-row-count]').textContent = `${visibleRows.length} registros`;
    renderAnalysisTable(byId(`view-${mode}`).querySelector('.analysis-table'), visibleRows);
    state.analysisParams[mode] = query;
    state.analysisPeriods[mode] = result.dataBarras ? formatDate(result.dataBarras) : 'Sem dados no período';
    byId('view-dashboard').querySelector('[data-reference-date]').textContent =
      state.analysisPeriods[mode];
    status.textContent = visibleRows.length
      ? `${formatNumber(visibleRows.length)} registros · análise atualizada`
      : 'Consulta concluída · nenhum registro encontrado.';
    status.classList.remove('is-stale', 'is-error');
    resultsPanel.classList.remove('is-stale');
    for (const exportButton of byId(`view-${mode}`).querySelectorAll('.export-actions .button')) {
      exportButton.disabled = false;
    }
    showToast(visibleRows.length ? 'Análise atualizada.' : 'Nenhum registro encontrado para esses filtros.');
  } catch (error) {
    status.textContent = error.message;
    status.classList.add('is-error');
    showToast(error.message, true);
  } finally {
    button.disabled = false;
    button.classList.remove('is-loading');
  }
}

function downloadExport(mode, format) {
  const query = state.analysisParams[mode];
  if (!query) {
    showToast('Gere uma análise antes de exportar.', true);
    return;
  }
  const downloadQuery = new URLSearchParams(query);
  downloadQuery.set('format', format);
  window.location.assign(`/api/export/${mode}?${downloadQuery}`);
}

function switchView(name) {
  byId('app-shell').classList.toggle('is-dashboard', name === 'dashboard');
  for (const tab of document.querySelectorAll('.sidebar-link')) {
    const active = tab.dataset.view === name;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-current', active ? 'page' : 'false');
  }
  for (const view of document.querySelectorAll('.primary-view')) {
    const active = view.id === `view-${name}`;
    view.classList.toggle('is-active', active);
    view.hidden = !active;
  }
  if (name === 'dashboard') refreshAnalysisOptions().catch((error) => showToast(error.message, true));
}

function switchDashboardMode(name) {
  byId('view-dashboard').querySelector('[data-reference-date]').textContent =
    state.analysisPeriods[name] ?? 'Aguardando consulta';
  for (const tab of document.querySelectorAll('.dashboard-tab')) {
    const active = tab.dataset.dashboardMode === name;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  for (const panel of document.querySelectorAll('.dashboard-mode-panel')) {
    const active = panel.id === `view-${name}`;
    panel.hidden = !active;
  }
}

function bindUpload() {
  const input = byId('file-input');
  const form = byId('upload-form');
  const zone = form;
  byId('choose-file').addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files[0];
    byId('file-name').textContent = file?.name ?? 'Nenhum arquivo selecionado';
    byId('upload-button').disabled = !file;
  });
  for (const eventName of ['dragenter', 'dragover']) {
    zone.addEventListener(eventName, (event) => {
      event.preventDefault();
      zone.classList.add('is-dragging');
    });
  }
  for (const eventName of ['dragleave', 'drop']) {
    zone.addEventListener(eventName, (event) => {
      event.preventDefault();
      zone.classList.remove('is-dragging');
    });
  }
  zone.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = input.files[0];
    if (!file) return;
    const data = new FormData();
    data.append('file', file);
    byId('upload-button').disabled = true;
    try {
      const result = await request('/api/ingestions', { method: 'POST', body: data });
      state.activeBatchId = result.lote.id_lote;
      state.activeBatchLayer = 'raw';
      await refreshBatches();
      await selectBatch(state.activeBatchId, 'raw');
      input.value = '';
      byId('file-name').textContent = 'Nenhum arquivo selecionado';
      showToast('Arquivo carregado na camada raw. Revise a origem antes de enviar para staging.');
    } catch (error) {
      showToast(error.message, true);
    } finally {
      byId('upload-button').disabled = !input.files.length;
    }
  });
}

function bindFilters() {
  for (const panel of document.querySelectorAll('.filter-panel')) {
    panel.addEventListener('change', (event) => {
      if (event.target.matches('[data-filter="axisSecondary"]')) {
        markAnalysisDirty(panel);
        return;
      }
      markAnalysisDirty(panel);
      if (event.target.matches('[data-filter="companyIds"]')) {
        updateComparativeControls(panel);
      }
      loadOptions(panel).catch((error) => showToast(error.message, true));
    });
    panel.querySelector('.run-analysis').addEventListener('click', () => runAnalysis(panel));
    panel.querySelector('[data-clear-filters]').addEventListener('click', () => {
      for (const control of panel.querySelectorAll('[data-filter]')) {
        if (control.multiple) {
          for (const option of control.options) option.selected = false;
        } else if (control.dataset.filter === 'grupoDfp') {
          control.value = 'CONSOLIDADO';
        } else if (control.type === 'checkbox') {
          control.checked = false;
        } else {
          control.value = '';
        }
      }
      updateComparativeControls(panel);
      markAnalysisDirty(panel);
      loadOptions(panel).catch((error) => showToast(error.message, true));
    });
  }
}

function bindExports() {
  for (const mode of ['individual', 'comparative']) {
    byId(`view-${mode}`).querySelector('.export-pdf')
      .addEventListener('click', () => downloadExport(mode, 'pdf'));
    byId(`view-${mode}`).querySelector('.export-csv')
      .addEventListener('click', () => downloadExport(mode, 'csv'));
    byId(`view-${mode}`).querySelector('.export-xlsx')
      .addEventListener('click', () => downloadExport(mode, 'xlsx'));
  }
}

async function initialize() {
  byId('app-shell').classList.add('is-dashboard');
  byId('today-label').textContent = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date());
  for (const tab of document.querySelectorAll('.sidebar-link')) {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  }
  for (const button of document.querySelectorAll('[data-open-view]')) {
    button.addEventListener('click', () => switchView(button.dataset.openView));
  }
  const dashboardTabs = [...document.querySelectorAll('.dashboard-tab')];
  for (const tab of dashboardTabs) {
    tab.addEventListener('click', () => switchDashboardMode(tab.dataset.dashboardMode));
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const currentIndex = dashboardTabs.indexOf(tab);
      const nextIndex = event.key === 'Home' ? 0
        : event.key === 'End' ? dashboardTabs.length - 1
          : (currentIndex + (event.key === 'ArrowRight' ? 1 : dashboardTabs.length - 1)) % dashboardTabs.length;
      dashboardTabs[nextIndex].focus();
      switchDashboardMode(dashboardTabs[nextIndex].dataset.dashboardMode);
    });
  }
  bindUpload();
  bindStagingTable();
  bindPicker();
  bindFilters();
  bindExports();
  for (const select of document.querySelectorAll('[data-company-filter]')) {
    select.addEventListener('change', () => {
      const panel = select.closest('.analysis-view');
      const mode = panel?.id.replace('view-', '');
      if (!mode || !state.analysisResults[mode]) return;
      if (select.dataset.companyFilter === 'bar') chartBars(mode, state.analysisResults[mode]);
      if (select.dataset.companyFilter === 'pie') chartAccountDonuts(mode, state.analysisResults[mode]);
    });
  }

  try {
    await request('/api/health');
    byId('database-label').textContent = 'Banco conectado';
    byId('database-label').parentElement.classList.add('is-online');
    await refreshBatches();
    if (state.batches.length) await selectBatch(state.batches[0].id_lote);
    await refreshAnalysisOptions();
  } catch (error) {
    byId('database-label').textContent = 'Banco indisponível';
    showToast(error.message, true);
  }
}

initialize();