export const INVENTORY_STORAGE_KEY = 'pharmaguard.inventory.v2';
export const DRAFT_STORAGE_KEY = 'pharmaguard.original.drafts.v1';
export const HISTORY_DAYS = 84;
export const DEFAULT_BUDGET_JOD = 500;

const isoDay = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const shiftDay = (date, offset) => {
  const next = new Date(date);
  next.setDate(next.getDate() + offset);
  return isoDay(next);
};
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Amman'}).format(new Date());
const parseNumber = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const normalized = String(value ?? '').trim().replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15)).replaceAll('٫', '.');
  return normalized === '' ? NaN : Number(normalized);
};
const ceilUnits = (value) => Math.ceil(value - 1e-9);
const sum = (values) => values.reduce((total, value) => total + value, 0);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const localDayOfWeek = (date) => new Date(`${date}T12:00:00`).getDay();

const productSeeds = [
  ['ORS-001', 'محلول الإماهة الفموية', 'Oral rehydration salts', 'Hydration', 28, 6, 0.42, 5],
  ['VTC-002', 'فيتامين ج 500 ملغ', 'Vitamin C 500 mg', 'Vitamins', 16, 5, 1.15, 4],
  ['VTD-003', 'فيتامين د 1000 وحدة', 'Vitamin D 1000 IU', 'Vitamins', 11, 4, 1.72, 6],
  ['THM-004', 'ميزان حرارة رقمي', 'Digital thermometer', 'Devices', 7, 3, 4.9, 2],
  ['SAN-005', 'معقم يدين 250 مل', 'Hand sanitizer 250 ml', 'Hygiene', 19, 5, 1.3, 7],
  ['GAU-006', 'شاش معقم', 'Sterile gauze', 'First aid', 21, 6, 0.78, 3],
  ['MSK-007', 'كمامات طبية', 'Medical masks', 'Hygiene', 45, 12, 0.19, 8],
  ['GLV-008', 'قفازات فحص', 'Examination gloves', 'Hygiene', 24, 8, 0.34, 4],
  ['SAL-009', 'محلول ملحي معقم', 'Sterile saline', 'First aid', 13, 5, 0.92, 5],
  ['BND-010', 'ضماد مرن', 'Elastic bandage', 'First aid', 9, 4, 1.55, 3],
  ['ICE-011', 'كمادة باردة فورية', 'Instant cold pack', 'First aid', 8, 3, 2.1, 2],
  ['PUL-012', 'مقياس أكسجة الإصبع', 'Finger pulse oximeter', 'Devices', 5, 2, 8.4, 2],
];

// Synthetic daily rates, deliberately varied from fast to slow moving.
const SAMPLE_RATES = [6, 3, 2, 0.4, 4, 2.5, 8, 5, 1.5, 0.8, 0.15, 0.1];
const SAMPLE_STOCK = [22, 16, 9, 7, 60, 18, 40, 30, 14, 9, 12, 5];

function makeOffers(index, unitCost, leadDays, anchorDate) {
  const rate = SAMPLE_RATES[index];
  const minUnits = Math.max(2, Math.min(12, Math.ceil(rate * 3)));
  return ['A', 'B'].map((key, second) => ({
    id: `O${index + 1}-${key}`,
    supplier: second ? 'مستودع الشفاء (اصطناعي)' : 'مورد النخبة (اصطناعي)',
    stockUnits: Math.max(20, Math.ceil(rate * 14 * (second ? 1.5 : 1))),
    minUnits: second ? minUnits + 4 : minUnits,
    leadDays: second ? leadDays + 2 + (index % 3) : leadDays,
    bonusUnits: second ? (index % 3 === 1 ? 2 : 0) : (index % 4 === 0 ? 1 : 0),
    unitPriceJod: Number((unitCost * (second ? 0.93 + (index % 5) * 0.02 : 1.04 + (index % 4) * 0.015)).toFixed(3)),
    discountPct: second ? (index % 4 === 1 ? 3 : 0) : (index % 3 === 0 ? 4 : 0),
    // Synthetic dates, far enough ahead that a saved sample stays usable.
    batchExpiresOn: shiftDay(new Date(`${anchorDate}T12:00:00`), 540),
    validUntil: shiftDay(new Date(`${anchorDate}T12:00:00`), 365),
  }));
}

export function createSyntheticInventory(anchorDate = today()) {
  const at = (offset) => shiftDay(new Date(`${anchorDate}T12:00:00`), offset);
  return productSeeds.map(([id, nameAr, nameEn, category, , safetyStock, unitCostJod, leadDays], index) => {
    const onHand = SAMPLE_STOCK[index];
    const sales = Array.from({ length: HISTORY_DAYS }, (_, dayIndex) => {
      const date = at(dayIndex - (HISTORY_DAYS - 1));
      const weekend = [5, 6].includes(localDayOfWeek(date)) ? 0.7 : 1;
      const stockout = (index % 4 === 0 && dayIndex % 23 === 3)
        || (index % 4 === 2 && dayIndex % 29 === 8)
        || (index === 3 && dayIndex > 58 && dayIndex < 64);
      const units = stockout ? 0 : Math.floor(SAMPLE_RATES[index] * weekend + ((dayIndex * 7 + index * 3) % 10) / 10);
      return { date, units, stockout };
    });
    const first = Math.ceil(onHand * 0.42);
    const second = Math.ceil(onHand * 0.33);
    // Two products carry a short-dated batch so FEFO expiry loss is visible.
    const nearDays = index === 4 ? 4 : index === 10 ? 9 : 25 + index;
    const batches = [
      { id: `${id}-B1`, quantity: first, expiresOn: at(nearDays), unitCostJod },
      { id: `${id}-B2`, quantity: second, expiresOn: at(83 + (index % 5) * 9), unitCostJod },
      { id: `${id}-B3`, quantity: onHand - first - second, expiresOn: at(190 + (index % 7) * 12), unitCostJod },
    ].filter((batch) => batch.quantity > 0);
    const pendingReceipts = index % 3 === 2 ? []
      : [{ id: `${id}-R1`, quantity: 6 + (index % 4) * 2, arrivesOn: at(index % 3 === 0 ? 3 + (index % 4) : 8 + (index % 4)), unitCostJod }];
    return {
      id, nameAr, nameEn, category, batches, pendingReceipts, safetyStock, sales,
      offers: makeOffers(index, unitCostJod, leadDays, anchorDate), stockCostJod: unitCostJod, synthetic: true,
    };
  });
}

export function inventoryOnHand(product) {
  return sum((product.batches || []).map((batch) => Math.max(0, Number(batch.quantity) || 0)));
}

export function validateInventory(products, anchorDate = today()) {
  const errors = [];
  if (!Array.isArray(products) || products.length < 1 || products.length > 100) {
    return { valid: false, errors: ['Import between 1 and 100 products.'] };
  }
  const ids = new Set();
  for (const [index, product] of products.entries()) {
    const prefix = `Row ${index + 2}`;
    if (!product || typeof product !== 'object') {
      errors.push(`${prefix}: row is not an object.`);
      continue;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{1,31}$/.test(String(product.id || ''))) errors.push(`${prefix}: SKU must be 2–32 letters, numbers, dots, slashes or hyphens.`);
    if (ids.has(String(product.id).toUpperCase())) errors.push(`${prefix}: duplicate SKU ${product.id}.`);
    ids.add(String(product.id).toUpperCase());
    if (!String(product.nameAr || '').trim()) errors.push(`${prefix}: Arabic product name is required.`);
    if (!String(product.nameEn || '').trim()) errors.push(`${prefix}: English product name is required.`);
    if ([product.nameAr, product.nameEn, product.category].some((value) => /^[=+@\t-]/.test(String(value || '')))) errors.push(`${prefix}: names and category cannot start with = + - or @.`);
    if (!String(product.category || '').trim()) errors.push(`${prefix}: category is required.`);
    const safety = parseNumber(product.safetyStock);
    if (!Number.isInteger(safety) || safety < 0 || safety > 100000) errors.push(`${prefix}: safety stock must be a whole number from 0 to 100,000.`);
    const batches = Array.isArray(product.batches) ? product.batches : [];
    if (inventoryOnHand(product) !== parseNumber(product.onHand ?? inventoryOnHand(product))) errors.push(`${prefix}: batch quantities must add up to on-hand stock.`);
    for (const batch of batches) {
      if (!Number.isInteger(parseNumber(batch.quantity)) || parseNumber(batch.quantity) < 0) errors.push(`${prefix}: batch quantities must be nonnegative whole numbers.`);
      if (!isIsoDate(batch.expiresOn)) errors.push(`${prefix}: batch expiry must be a valid date.`);
      if (batch.unitCostJod !== null && batch.unitCostJod !== undefined && (!Number.isFinite(parseNumber(batch.unitCostJod)) || parseNumber(batch.unitCostJod) < 0)) errors.push(`${prefix}: batch cost must be nonnegative or blank.`);
    }
    for (const receipt of product.pendingReceipts || []) {
      if (!Number.isInteger(parseNumber(receipt.quantity)) || parseNumber(receipt.quantity) < 0 || !isIsoDate(receipt.arrivesOn)) errors.push(`${prefix}: pending receipts need a whole quantity and valid arrival date.`);
    }
    if (!Array.isArray(product.sales) || product.sales.length !== HISTORY_DAYS) errors.push(`${prefix}: include exactly 84 daily sales observations.`);
    else {
      for (const point of product.sales) {
        const blankStockout = point.stockout === true && (point.units === null || point.units === '');
        if (!isIsoDate(point.date) || (!blankStockout && (!Number.isFinite(parseNumber(point.units)) || parseNumber(point.units) < 0))) {
          errors.push(`${prefix}: each sales observation needs a date and nonnegative units.`);
          break;
        }
        if (typeof point.stockout !== 'boolean') {
          errors.push(`${prefix}: each sales observation needs a stockout yes/no value.`);
          break;
        }
      }
    }
    if (product.stockCostJod !== null && product.stockCostJod !== undefined && (!Number.isFinite(parseNumber(product.stockCostJod)) || parseNumber(product.stockCostJod) < 0)) errors.push(`${prefix}: stock cost must be blank or nonnegative.`);
    for (const offer of product.offers || []) {
      if (!Number.isInteger(parseNumber(offer.stockUnits)) || parseNumber(offer.stockUnits) < 0) errors.push(`${prefix}: offer stock must be a nonnegative whole number.`);
      if (!Number.isInteger(parseNumber(offer.minUnits)) || parseNumber(offer.minUnits) < 1) errors.push(`${prefix}: offer minimum must be a positive whole number.`);
      if (!Number.isInteger(parseNumber(offer.leadDays)) || parseNumber(offer.leadDays) < 0) errors.push(`${prefix}: offer lead time must be a nonnegative whole number.`);
      if (!Number.isInteger(parseNumber(offer.bonusUnits)) || parseNumber(offer.bonusUnits) < 0) errors.push(`${prefix}: offer bonus must be a nonnegative whole number.`);
      if (!Number.isFinite(parseNumber(offer.unitPriceJod)) || parseNumber(offer.unitPriceJod) < 0) errors.push(`${prefix}: offer price must be nonnegative.`);
      if (!Number.isFinite(parseNumber(offer.discountPct)) || parseNumber(offer.discountPct) < 0 || parseNumber(offer.discountPct) > 99) errors.push(`${prefix}: offer discount must be from 0 to 99%.`);
      if (offer.taxPct !== undefined && !(parseNumber(offer.taxPct) >= 0 && parseNumber(offer.taxPct) <= 100)) errors.push(`${prefix}: offer tax must be from 0 to 100%.`);
      if (offer.bonusBuy !== undefined && !(Number.isInteger(offer.bonusBuy) && offer.bonusBuy >= 0)) errors.push(`${prefix}: offer bonus threshold must be a whole number.`);
      if ([offer.batchExpiresOn, offer.validUntil].some((value) => value !== undefined && !isIsoDate(value))) errors.push(`${prefix}: offer dates must be valid.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function estimateDemand(product) {
  const observed = (product.sales || []).filter((point) => !point.stockout && point.units !== null && Number.isFinite(Number(point.units)));
  const overall = observed.length ? sum(observed.map((point) => Number(point.units))) / observed.length : 0;
  if (Number.isFinite(product.serverDaily)) return { dailyRate:product.serverDaily,
    overallAverage:overall, observations:observed.length, fallback:!product.projection?.length,
    weekdayRates:Array(7).fill(product.serverDaily) };
  if (observed.length < 14) {
    return { dailyRate: overall, overallAverage: overall, observations: observed.length, fallback: true, weekdayRates: Array(7).fill(overall) };
  }
  const weekdayRates = Array.from({ length: 7 }, (_, weekday) => {
    const values = observed.filter((point) => localDayOfWeek(point.date) === weekday).map((point) => Number(point.units));
    const weekdayMean = values.length ? sum(values) / values.length : overall;
    const priorDays = 4;
    return (sum(values) + priorDays * overall) / (values.length + priorDays);
  });
  return { dailyRate: sum(weekdayRates) / 7, overallAverage: overall, observations: observed.length, fallback: false, weekdayRates };
}

/** True when the offer can still be ordered on the given day (undated sample offers can). */
export const offerValidOn = (offer, day) => !offer.validUntil || offer.validUntil >= day;

export function reorderPoint(product, offer = product.offers?.find((item) => offerValidOn(item, today()))) {
  const rate = estimateDemand(product).dailyRate;
  const lead = Math.max(0, Number(offer?.leadDays) || 0);
  return ceilUnits(rate * lead) + Math.max(0, Number(product.safetyStock) || 0);
}

export function daysOfCover(product) {
  const rate = estimateDemand(product).dailyRate;
  const available = inventoryOnHand(product) + sum((product.pendingReceipts || []).map((receipt) => Number(receipt.quantity) || 0));
  return rate > 0 ? available / rate : Infinity;
}

export function estimateExpiry(product, horizonDays = 84, anchorDate = today()) {
  const stock = (product.batches || []).map((batch) => ({ ...batch, remaining: Number(batch.quantity) || 0 }))
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  const demand = estimateDemand(product);
  const expired = [];
  let pending = [...(product.pendingReceipts || [])].map((receipt) => ({ ...receipt, remaining: Number(receipt.quantity) || 0 }));
  for (let offset = 0; offset < horizonDays; offset++) {
    const day = shiftDay(new Date(`${anchorDate}T12:00:00`), offset);
    for (const receipt of pending.filter((item) => item.arrivesOn === day)) {
      stock.push({ id: receipt.id, remaining: receipt.remaining, expiresOn: shiftDay(new Date(`${day}T12:00:00`), 730), unitCostJod: receipt.unitCostJod ?? null });
    }
    stock.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
    for (let index = stock.length - 1; index >= 0; index--) {
      if (stock[index].expiresOn < day) {
        const batch = stock[index];
        if (batch.remaining > 1e-9) expired.push({ id: batch.id, units: batch.remaining, expiresOn: batch.expiresOn, costJod: batch.unitCostJod == null ? null : batch.remaining * batch.unitCostJod });
        stock.splice(index, 1);
      }
    }
    let needed = demand.weekdayRates[localDayOfWeek(day)];
    for (const batch of stock) {
      if (needed <= 1e-9) break;
      const used = Math.min(batch.remaining, needed);
      batch.remaining -= used;
      needed -= used;
    }
    for (let index = stock.length - 1; index >= 0; index--) {
      if (stock[index].expiresOn <= day) {
        const batch = stock[index];
        if (batch.remaining > 1e-9) expired.push({ id: batch.id, units: batch.remaining, expiresOn: batch.expiresOn, costJod: batch.unitCostJod == null ? null : batch.remaining * batch.unitCostJod });
        stock.splice(index, 1);
      }
    }
  }
  const expiryUnits = sum(expired.map((batch) => batch.units));
  const priced = expired.filter((batch) => batch.costJod !== null);
  return {
    batches: expired,
    expiryUnits,
    expiryJod: sum(priced.map((batch) => batch.costJod)),
    unpricedUnits: sum(expired.filter((batch) => batch.costJod === null).map((batch) => batch.units)),
  };
}

export function updateOnHand(product, nextOnHand) {
  const target = parseNumber(nextOnHand);
  if (!Number.isInteger(target) || target < 0 || target > 100000) throw new Error('On-hand stock must be a whole number from 0 to 100,000.');
  const batches = (product.batches || []).map((batch) => ({ ...batch }));
  const current = inventoryOnHand(product);
  const difference = target - current;
  if (difference > 0) {
    if (!batches.length) throw new Error('Add a dated batch before increasing stock.');
    batches.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
    batches[batches.length - 1].quantity += difference;
  } else if (difference < 0) {
    let remove = -difference;
    batches.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
    for (const batch of batches) {
      const amount = Math.min(batch.quantity, remove);
      batch.quantity -= amount;
      remove -= amount;
      if (!remove) break;
    }
  }
  return { ...product, onHand: target, batches };
}

function csvCell(value) {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const INVENTORY_IMPORT_HEADERS = [
  'sku', 'name_ar', 'name_en', 'category', 'on_hand', 'safety_stock', 'stock_cost_jod',
  'pending_1_qty', 'pending_1_date', 'pending_2_qty', 'pending_2_date',
  'batch_1_qty', 'batch_1_expiry', 'batch_2_qty', 'batch_2_expiry', 'batch_3_qty', 'batch_3_expiry',
  ...Array.from({ length: HISTORY_DAYS }, (_, index) => `sales_${String(index + 1).padStart(2, '0')}`),
  ...Array.from({ length: HISTORY_DAYS }, (_, index) => `stockout_${String(index + 1).padStart(2, '0')}`),
];

export function inventoryTemplateCsv() {
  return `${INVENTORY_IMPORT_HEADERS.map(csvCell).join(',')}\r\n`;
}

function parseCsvMatrix(text) {
  const rows = [];
  let row = [], value = '', quoted = false, afterQuote = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { value += '"'; index++; }
      else if (char === '"') { quoted = false; afterQuote = true; }
      else value += char;
    } else if (afterQuote && char !== ',' && char !== '\r' && char !== '\n' && char !== ' ' && char !== '\t') {
      throw new Error('CSV has characters after a closing quote.');
    } else if (char === '"' && !value && !afterQuote) quoted = true;
    else if (char === ',') { row.push(value); value = ''; afterQuote = false; }
    else if (char === '\n' || char === '\r') {
      row.push(value); value = ''; afterQuote = false;
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      if (char === '\r' && text[index + 1] === '\n') index++;
    } else if (!afterQuote) value += char;
  }
  if (quoted) throw new Error('CSV has an unclosed quoted field.');
  row.push(value);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

export function parseInventoryMatrix(matrix, anchorDate = today()) {
  if (!Array.isArray(matrix) || matrix.length < 2) throw new Error('The import file needs a header row and at least one product.');
  const headers = matrix[0].map((cell) => String(cell ?? '').trim().replace(/^\uFEFF/, ''));
  if (headers.length !== INVENTORY_IMPORT_HEADERS.length || headers.some((header, index) => header !== INVENTORY_IMPORT_HEADERS[index])) {
    throw new Error(`Use the downloaded template columns in order (${INVENTORY_IMPORT_HEADERS.length} columns).`);
  }
  const products = matrix.slice(1).map((cells, rowIndex) => {
    const cell = (header) => String(cells[headers.indexOf(header)] ?? '').trim()
      .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
    const id = cell('sku');
    const onHand = parseNumber(cell('on_hand'));
    const batches = Array.from({ length: 3 }, (_, index) => {
      const quantity = parseNumber(cell(`batch_${index + 1}_qty`));
      const expiresOn = cell(`batch_${index + 1}_expiry`);
      if (!Number.isFinite(quantity) && !expiresOn) return null;
      return { id: `${id}-B${index + 1}`, quantity, expiresOn, unitCostJod: cell('stock_cost_jod') ? parseNumber(cell('stock_cost_jod')) : null };
    }).filter(Boolean);
    const pendingReceipts = Array.from({ length: 2 }, (_, index) => {
      const quantity = parseNumber(cell(`pending_${index + 1}_qty`));
      const arrivesOn = cell(`pending_${index + 1}_date`);
      if (!Number.isFinite(quantity) && !arrivesOn) return null;
      return { id: `${id}-R${index + 1}`, quantity, arrivesOn, unitCostJod: cell('stock_cost_jod') ? parseNumber(cell('stock_cost_jod')) : null };
    }).filter(Boolean);
    const sales = Array.from({ length: HISTORY_DAYS }, (_, index) => {
      const suffix = String(index + 1).padStart(2, '0');
      const stockoutValue = cell(`stockout_${suffix}`);
      const stockout = stockoutValue === '1';
      const salesValue = cell(`sales_${suffix}`);
      return {
        date: shiftDay(new Date(`${anchorDate}T12:00:00`), index - (HISTORY_DAYS - 1)),
        units: salesValue === '' && stockout ? null : parseNumber(salesValue),
        stockout,
      };
    });
    if (sales.some((point, index) => (point.units === null && !point.stockout)
      || point.units !== null && (!Number.isFinite(point.units) || point.units < 0)
      || !['0', '1'].includes(cell(`stockout_${String(index + 1).padStart(2, '0')}`)))) {
      throw new Error(`Row ${rowIndex + 2}: provide all 84 sales values (blank is allowed only on stockout days) and stockout flags (0 or 1).`);
    }
    return {
      id, nameAr: cell('name_ar'), nameEn: cell('name_en'), category: cell('category'),
      batches, pendingReceipts, safetyStock: parseNumber(cell('safety_stock')),
      sales, offers: [], stockCostJod: cell('stock_cost_jod') ? parseNumber(cell('stock_cost_jod')) : null,
      synthetic: false, onHand,
    };
  });
  const validation = validateInventory(products, anchorDate);
  if (!validation.valid) throw new Error(validation.errors.slice(0, 12).join(' '));
  return products;
}

export function parseInventoryCsv(text, anchorDate = today()) {
  if (typeof text !== 'string' || !text.trim() || text.length > 2_000_000) throw new Error('CSV is empty or exceeds the 2 MiB limit.');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) throw new Error('CSV contains unsupported control characters.');
  return parseInventoryMatrix(parseCsvMatrix(text), anchorDate);
}

/** Price of one paid unit: discounts first, then tax on the discounted price. */
export const unitCost = (offer, extraDiscountPct = 0) => Number(offer.unitPriceJod)
  * (1 - Number(offer.discountPct) / 100) * (1 - extraDiscountPct / 100) * (1 + Number(offer.taxPct || 0) / 100);
// Buy N get M, repeating for each complete N. Offers saved before N existed use the minimum order.
export const bonusThreshold = (offer) => Number(offer.bonusBuy ?? offer.minUnits);
export const bonusFor = (offer, paid) => Number(offer.bonusUnits) > 0 && bonusThreshold(offer) > 0
  ? Math.floor(paid / bonusThreshold(offer)) * Number(offer.bonusUnits) : 0;
const roundJod = (value) => Math.round(value * 1000) / 1000;

function maxPaidUnits(offer) {
  let paid=0, hi=Number(offer.stockUnits);
  while(paid<hi){
    const mid=Math.ceil((paid+hi)/2);
    if(mid+bonusFor(offer,mid)>offer.stockUnits) hi=mid-1;
    else paid=mid;
  }
  return paid;
}

// Smallest paid quantity (at least the minimum) whose delivery covers the need, capped by stock.
function paidForNeed(offer, need) {
  const max = maxPaidUnits(offer);
  let paid = Number(offer.minUnits);
  let hi=max;
  while(paid<hi){
    const mid=Math.floor((paid+hi)/2);
    if(mid+bonusFor(offer,mid)<need) paid=mid+1;
    else hi=mid;
  }
  return Math.min(paid, max);
}

/** Effective cost per delivered unit for the smallest allowed order. */
export function offerEffectiveUnit(offer) {
  const paid = Number(offer.minUnits);
  return unitCost(offer) * paid / (paid + bonusFor(offer, paid));
}

function cloneBatches(product) {
  const batches = (product.batches || []).map((batch) => ({
    id: batch.id, remaining: Number(batch.quantity) || 0, expiresOn: batch.expiresOn,
    unitCostJod: batch.unitCostJod ?? product.stockCostJod ?? null,
  }));
  for (const receipt of product.pendingReceipts || []) {
    batches.push({
      id: receipt.id, remaining: Number(receipt.quantity) || 0, arrivesOn: receipt.arrivesOn,
      expiresOn: shiftDay(new Date(`${receipt.arrivesOn}T12:00:00`), 730),
      unitCostJod: receipt.unitCostJod ?? product.stockCostJod ?? null,
    });
  }
  return batches;
}

function simulateProduct(product, order, settings, startDate, fromDay = 0) {
  const demandProfile = estimateDemand(product);
  const factor = 1 + settings.demandPct / 100;
  const dailyDemand = (offset) => (product.projection?.[offset] ?? demandProfile.weekdayRates[localDayOfWeek(shiftDay(new Date(`${startDate}T12:00:00`), offset))]) * factor;
  const batches = cloneBatches(product);
  if (order?.payUnits) {
    const delivered = order.payUnits + order.bonusUnits;
    batches.push({
      id: `WHATIF-${product.id}`, remaining: delivered,
      arrivesOn: shiftDay(new Date(`${startDate}T12:00:00`), order.arrivalDays),
      // The offer's real batch date; undated sample offers are assumed not to expire in the horizon.
      expiresOn: order.offer.batchExpiresOn || shiftDay(new Date(`${startDate}T12:00:00`), settings.horizonDays + 730),
      unitCostJod: order.costJod / delivered,
    });
  }
  batches.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  let unmetUnits = 0, shortageItemDays = 0, unmetFromArrival = 0;
  const expired = [];
  for (let offset = 0; offset < settings.horizonDays; offset++) {
    const date = shiftDay(new Date(`${startDate}T12:00:00`), offset);
    let needed = dailyDemand(offset);
    const usable = batches.filter((batch) => (!batch.arrivesOn || batch.arrivesOn <= date) && batch.expiresOn >= date);
    for (const batch of usable) {
      if (needed <= 1e-9) break;
      const used = Math.min(batch.remaining, needed);
      batch.remaining -= used;
      needed -= used;
    }
    if (needed > 1e-9) {
      unmetUnits += needed;
      shortageItemDays += 1;
      if (offset >= fromDay) unmetFromArrival += needed;
    }
    for (let index = batches.length - 1; index >= 0; index--) {
      if (batches[index].expiresOn <= date && (!batches[index].arrivesOn || batches[index].arrivesOn <= date)) {
        if (batches[index].remaining > 1e-9) expired.push({
          units: batches[index].remaining,
          costJod: batches[index].unitCostJod == null ? null : batches[index].remaining * batches[index].unitCostJod,
        });
        batches.splice(index, 1);
      }
    }
  }
  const expiryJod = sum(expired.filter((batch) => batch.costJod !== null).map((batch) => batch.costJod));
  return {
    unmetUnits, shortageItemDays, unmetFromArrival,
    endStock: sum(batches.filter((batch) => !batch.arrivesOn || batch.arrivesOn <= shiftDay(new Date(`${startDate}T12:00:00`), settings.horizonDays - 1)).map((batch) => batch.remaining)),
    expiryUnits: sum(expired.map((batch) => batch.units)),
    expiryJod,
    unpricedExpiryUnits: sum(expired.filter((batch) => batch.costJod === null).map((batch) => batch.units)),
  };
}

const STRATEGIES = [
  { id: 'buyNow', label: { ar: 'الشراء الآن', en: 'Buy now' } },
  { id: 'lowestPrice', label: { ar: 'أقل سعر فعلي', en: 'Lowest effective price' } },
  { id: 'defer', label: { ar: 'تأجيل الشراء', en: 'Defer purchase' } },
  { id: 'noOrder', label: { ar: 'دون طلب', en: 'No order' } },
];

export function getStrategies() {
  return STRATEGIES.map((item) => ({ id: item.id, label: item.label }));
}

export function normalizeScenario(settings = {}) {
  return {
    budgetJod: clamp(parseNumber(settings.budgetJod ?? DEFAULT_BUDGET_JOD), 0, 100000),
    demandPct: clamp(parseNumber(settings.demandPct ?? 0), -100, 300),
    purchaseDelayDays: clamp(Math.round(parseNumber(settings.purchaseDelayDays ?? 7)), 0, 90),
    horizonDays: clamp(Math.round(parseNumber(settings.horizonDays ?? 14)), 1, 84),
    extraSupplierDelayDays: clamp(Math.round(parseNumber(settings.extraSupplierDelayDays ?? 0)), 0, 90),
    hypotheticalDiscountPct: clamp(parseNumber(settings.hypotheticalDiscountPct ?? 0), 0, 99),
  };
}

export function runSimulation(products, rawSettings = {}, startDate = today()) {
  const settings = normalizeScenario(rawSettings);
  const at = (offset) => shiftDay(new Date(`${startDate}T12:00:00`), offset);
  const candidates = products.map((product) => {
    const demand = estimateDemand(product);
    const cover = demand.dailyRate > 0 ? inventoryOnHand(product) / demand.dailyRate : Infinity;
    return { product, demand, cover };
  }).sort((a, b) => a.cover - b.cover || a.product.id.localeCompare(b.product.id));
  const unusable = new Set();
  const strategies = STRATEGIES.map((strategy) => {
    let remainingBudget = settings.budgetJod;
    let spendJod = 0;
    const orders = new Map();
    const omitted = new Map();
    if (strategy.id !== 'noOrder') {
      const queue = [];
      for (const { product, demand } of candidates) {
        const offers = product.offers || [];
        const skip = (reason) => {
          omitted.set(product.id, reason);
          if (strategy.id === 'buyNow') unusable.add(product.id);
        };
        if (!demand.observations) { omitted.set(product.id,'insufficient sales history'); continue; }
        if (!offers.length) { skip('no supplier offers or verified prices in imported data'); continue; }
        const orderDay = strategy.id === 'defer' ? settings.purchaseDelayDays : 0;
        const current = offers.filter((offer) => offerValidOn(offer, at(orderDay)));
        if (!current.length) { skip('offer validity ended before the order day'); continue; }
        const eligible = current.filter((offer) => maxPaidUnits(offer) >= Number(offer.minUnits));
        if (!eligible.length) { skip('supplier stock is below minimum order'); continue; }
        const delay = orderDay + settings.extraSupplierDelayDays;
        const inTime = eligible.map((offer) => ({ offer, arrivalDays: Number(offer.leadDays) + delay }))
          .filter((entry) => entry.arrivalDays < settings.horizonDays);
        if (!inTime.length) { skip(`arrival after ${settings.horizonDays}-day horizon`); continue; }
        const fresh = inTime.filter((entry) => !entry.offer.batchExpiresOn || entry.offer.batchExpiresOn > at(entry.arrivalDays));
        if (!fresh.length) { skip('batch expires before arrival'); continue; }
        const choices = fresh.map((entry) => {
          const baseline = simulateProduct(product, null, settings, startDate, entry.arrivalDays);
          const need = Math.max(0, Math.ceil(baseline.unmetFromArrival + Number(product.safetyStock || 0) - baseline.endStock - 1e-9));
          const wanted = paidForNeed(entry.offer, need);
          const price = unitCost(entry.offer, settings.hypotheticalDiscountPct);
          return { ...entry, need, wanted, price, effective: price * wanted / (wanted + bonusFor(entry.offer, wanted)) };
        }).filter((entry) => entry.need > 0);
        if (!choices.length) { omitted.set(product.id, 'on-hand and pending stock cover the horizon'); continue; }
        choices.sort((a, b) => (strategy.id === 'buyNow' ? a.arrivalDays - b.arrivalDays : 0)
          || a.effective - b.effective || a.arrivalDays - b.arrivalDays || a.offer.id.localeCompare(b.offer.id));
        queue.push({ product, choices });
      }
      // Reserve full urgent packages before optional safety. Never count a bonus twice.
      function allocate(row, choice, phase) {
        const { product } = row;
        const { offer, arrivalDays, price, need } = choice;
        const urgent = Math.max(0, need - product.safetyStock);
        const target = phase === 'safety' ? need : urgent;
        const prior = orders.get(product.id);
        if (!target || (prior && prior.deliveredUnits >= target)) return false;
        const cap = roundJod(remainingBudget + (prior?.costJod || 0));
        const wanted = paidForNeed(offer,target);
        const payUnits = price > 0 ? Math.min(wanted, Math.floor((cap+1e-9)/price)) : wanted;
        if (payUnits < offer.minUnits) return false;
        const bonusUnits = bonusFor(offer,payUnits);
        const deliveredUnits = payUnits+bonusUnits;
        const costJod = roundJod(price*payUnits);
        if (costJod>cap || (prior && deliveredUnits<=prior.deliveredUnits)) return false;
        const order = {offer,arrivalDays,need,payUnits,bonusUnits,deliveredUnits,costJod,paidUnitPrice:price,
          formula: 'urgent '+urgent+' + safety '+product.safetyStock+' = '+need+'; paid '+payUnits+' + bonus '+bonusUnits};
        orders.set(product.id,order);
        remainingBudget = roundJod(cap-costJod);
        spendJod = roundJod(settings.budgetJod-remainingBudget);
        return true;
      }
      const reserved = queue.map(row=>{
        const packages = row.choices.map(choice=>{
          const urgent = Math.max(0, choice.need-row.product.safetyStock);
          const paid = paidForNeed(choice.offer,urgent);
          if (!urgent || paid+bonusFor(choice.offer,paid)<urgent) return null;
          return {choice,cost:roundJod(paid*choice.price)};
        }).filter(Boolean);
        return {row,packages};
      }).filter(x=>x.packages.length);
      // Keep preferred supplier if feasible without displacing another urgent SKU.
      for(const r of reserved) r.min = Math.min(...r.packages.map(p=>p.cost));
      reserved.sort((a,b)=>a.min-b.min);
      let total=0;
      const funded=reserved.filter(r=>{
        if(roundJod(total+r.min)>remainingBudget)return false;
        total=roundJod(total+r.min);return true;
      });
      for(const r of funded){
        total=roundJod(total-r.min);
        const option=r.packages.find(p=>p.cost<=roundJod(remainingBudget-total));
        if(option) allocate(r.row,option.choice,'urgent');
      }
      for(const phase of ['urgent','safety']){
        for(const row of queue){
          const prior=orders.get(row.product.id);
          const options=prior ? row.choices.filter(o=>o.offer.id===prior.offer.id) : row.choices;
          for(const choice of options) if(allocate(row,choice,phase))break;
        }
      }
      for(const {product} of queue) if(!orders.has(product.id)) omitted.set(product.id,'budget below supplier minimum order');
    } else {
      for (const product of products) omitted.set(product.id, 'no-order comparison selected');
    }
    const lines = products.map((product) => {
      const order = orders.get(product.id);
      const outcome = simulateProduct(product, order, settings, startDate);
      const priority = candidates.findIndex((candidate) => candidate.product.id === product.id);
      return {
        productId: product.id,
        nameAr: product.nameAr,
        nameEn: product.nameEn,
        coverDays: candidates[priority].cover,
        priority: priority + 1,
        order: order ? {
          supplier: order.offer.supplier,
          offerId: order.offer.id,
          origin: order.offer.origin || 'sample',
          payUnits: order.payUnits,
          bonusUnits: order.bonusUnits,
          deliveredUnits: order.deliveredUnits,
          listPriceJod: Number(order.offer.unitPriceJod),
          taxPct: Number(order.offer.taxPct || 0),
          unitPriceJod: order.paidUnitPrice,
          effectiveUnitPriceJod: order.costJod / order.deliveredUnits,
          costJod: order.costJod,
          arrivalDays: order.arrivalDays,
          need: order.need,
          formula: order.formula,
          baseDiscountPct: Number(order.offer.discountPct),
          hypotheticalDiscountPct: settings.hypotheticalDiscountPct,
          ...(order.offer.batchExpiresOn ? { batchExpiresOn: order.offer.batchExpiresOn } : {}),
          ...(order.offer.validUntil ? { validUntil: order.offer.validUntil } : {}),
        } : null,
        omittedReason: omitted.get(product.id) || null,
        ...outcome,
      };
    });
    return {
      id: strategy.id,
      label: strategy.label,
      spendJod,
      remainingBudgetJod: Math.max(0, remainingBudget),
      unmetUnits: sum(lines.map((line) => line.unmetUnits)),
      shortageItemDays: sum(lines.map((line) => line.shortageItemDays)),
      expiryUnits: sum(lines.map((line) => line.expiryUnits)),
      expiryJod: sum(lines.map((line) => line.expiryJod)),
      unpricedExpiryUnits: sum(lines.map((line) => line.unpricedExpiryUnits)),
      lines,
    };
  });
  const ranked = [...strategies].sort((a, b) => Number(a.unmetUnits.toFixed(1)) - Number(b.unmetUnits.toFixed(1))
    || Number(a.expiryJod.toFixed(2)) - Number(b.expiryJod.toFixed(2))
    || Number(a.spendJod.toFixed(2)) - Number(b.spendJod.toFixed(2))
    || a.id.localeCompare(b.id)).map((strategy, index) => ({ ...strategy, rank: index + 1 }));
  // A winner is named only when the data can be compared and one plan is visibly ahead.
  const shortages = ranked.find((strategy) => strategy.id === 'noOrder').lines.filter((line) => line.unmetUnits > 1e-9);
  const shown = (s) => [s.unmetUnits.toFixed(1), s.expiryJod.toFixed(2), s.spendJod.toFixed(2)].join('|');
  const verdictReason = shortages.some((line) => unusable.has(line.productId)) ? 'no-offers'
    : candidates.some((candidate) => !candidate.demand.observations) ? 'no-demand'
      : ranked.some((strategy) => strategy.unpricedExpiryUnits > 0) ? 'unknown-cost'
        : ranked.slice(1).some((strategy) => shown(strategy) === shown(ranked[0])) ? 'tie' : null;
  return {
    settings, strategies: ranked, recommendedId: ranked[0]?.id || 'noOrder',
    winnerId: verdictReason ? null : ranked[0].id, verdictReason, startDate,
  };
}

export function makeDraftFingerprint(result) {
  return JSON.stringify({
    settings: result.settings,
    recommendedId: result.recommendedId,
    strategies: result.strategies.map((strategy) => ({
      id: strategy.id,
      lines: strategy.lines.filter((line) => line.order).map((line) => [line.productId, line.order.supplier, line.order.payUnits, line.order.costJod]),
    })),
  });
}

export function toInventoryCsv(products) {
  const rows = [INVENTORY_IMPORT_HEADERS];
  for (const product of products) {
    const batches = [...(product.batches || [])].sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
    const receipts = [...(product.pendingReceipts || [])].sort((a, b) => a.arrivesOn.localeCompare(b.arrivesOn));
    const row = [
      product.id, product.nameAr, product.nameEn, product.category, inventoryOnHand(product),
      product.safetyStock, product.stockCostJod ?? '',
    ];
    for (let index = 0; index < 2; index++) row.push(receipts[index]?.quantity ?? '', receipts[index]?.arrivesOn ?? '');
    for (let index = 0; index < 3; index++) row.push(batches[index]?.quantity ?? '', batches[index]?.expiresOn ?? '');
    for (let index = 0; index < HISTORY_DAYS; index++) row.push(product.sales?.[index]?.units ?? '');
    for (let index = 0; index < HISTORY_DAYS; index++) row.push(product.sales?.[index]?.stockout ? '1' : '0');
    rows.push(row);
  }
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function isIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(new Date(`${value}T00:00:00`).getTime())
    && isoDay(new Date(`${value}T00:00:00`)) === value;
}

export function getTodayIso() {
  return today();
}

// ───── Supplier offers ─────
export const OFFER_HEADERS = ['supplier_name', 'product_sku', 'unit_price_excl_tax', 'tax_pct', 'discount_pct', 'min_paid_qty',
  'bonus_buy_qty', 'bonus_free_qty', 'available_qty_incl_bonus', 'lead_days', 'batch_expiry', 'offer_valid_until'];
export const MAX_OFFERS_PER_PRODUCT = 20;
const OFFER_NUMBERS = {
  unit_price_excl_tax: ['unitPriceJod', 0, 99999.999, false], tax_pct: ['taxPct', 0, 100, false], discount_pct: ['discountPct', 0, 99, false],
  min_paid_qty: ['minUnits', 1, 100000, true], bonus_buy_qty: ['bonusBuy', 0, 100000, true], bonus_free_qty: ['bonusUnits', 0, 100000, true],
  available_qty_incl_bonus: ['stockUnits', 0, 1000000, true], lead_days: ['leadDays', 0, 365, true],
};
const cellText = (value) => String(value ?? '').trim().replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15)).replaceAll('٫', '.');
export const offerKey = (productId, offer) => [String(offer.supplier).trim().replace(/\s+/g, ' ').toLocaleLowerCase(),
  String(productId).toUpperCase(), offer.batchExpiresOn || ''].join('|');

/** One offer from text cells keyed by OFFER_HEADERS. Errors name the column and a code. */
export function readOffer(cells) {
  const errors = [];
  const supplier = String(cells.supplier_name ?? '').replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15)).trim().replace(/\s+/g, ' ');
  if (!supplier || supplier.length > 120 || /^[=+@\-]/.test(supplier) || /[\u0000-\u001f]/.test(supplier)) errors.push({ column: 'supplier_name', code: 'name' });
  const offer = { supplier };
  for (const [column, [key, min, max, whole]] of Object.entries(OFFER_NUMBERS)) {
    const text = cellText(cells[column]);
    const value = Number(text);
    const ok = (whole ? /^\d{1,7}$/ : /^\d{1,6}(\.\d{1,3})?$/).test(text) && value >= min && value <= max;
    if (!ok) errors.push({ column, code: whole ? 'whole' : 'number', min, max });
    offer[key] = value;
  }
  if (offer.bonusUnits > 0 && !(offer.bonusBuy >= 1)) errors.push({ column: 'bonus_buy_qty', code: 'bonus' });
  for (const [column, key] of [['batch_expiry', 'batchExpiresOn'], ['offer_valid_until', 'validUntil']]) {
    const text = cellText(cells[column]);
    if (!isIsoDate(text)) errors.push({ column, code: 'date' });
    offer[key] = text;
  }
  return { offer, productId: cellText(cells.product_sku), errors };
}

/** Validate a whole file against the active inventory. Any error means nothing is applied. */
export function parseOfferMatrix(matrix, products) {
  const fail = (row, column, code) => ({ items: [], errors: [{ row, column, code }] });
  if (!Array.isArray(matrix) || matrix.length < 2) return fail(1, '', 'empty');
  const headers = matrix[0].map((cell) => String(cell ?? '').trim().replace(/^\uFEFF/, ''));
  if (headers.length !== OFFER_HEADERS.length || headers.some((header, i) => header !== OFFER_HEADERS[i])) return fail(1, '', 'headers');
  if (matrix.length > 501) return fail(1, '', 'too-many');
  const bySku = new Map(products.map((product) => [product.id.toUpperCase(), product]));
  const keys = new Set(products.flatMap((product) => product.offers.map((offer) => offerKey(product.id, offer))));
  const counts = new Map(products.map((product) => [product.id, product.offers.length]));
  const items = [], errors = [];
  matrix.slice(1).forEach((cells, index) => {
    const row = index + 2;
    if (cells.length > OFFER_HEADERS.length && cells.slice(OFFER_HEADERS.length).some((cell) => String(cell ?? '').trim())) errors.push({ row, column: '', code: 'columns' });
    const read = readOffer(Object.fromEntries(OFFER_HEADERS.map((header, i) => [header, cells[i]])));
    errors.push(...read.errors.map((error) => ({ row, ...error })));
    const product = bySku.get(read.productId.toUpperCase());
    if (!product) { errors.push({ row, column: 'product_sku', code: 'unknown-sku' }); return; }
    if (read.errors.length) return;
    const key = offerKey(product.id, read.offer);
    if (keys.has(key)) { errors.push({ row, column: 'supplier_name', code: 'duplicate' }); return; }
    keys.add(key);
    counts.set(product.id, counts.get(product.id) + 1);
    if (counts.get(product.id) > MAX_OFFERS_PER_PRODUCT) errors.push({ row, column: 'product_sku', code: 'too-many' });
    items.push({ productId: product.id, offer: read.offer });
  });
  return errors.length ? { items: [], errors } : { items, errors };
}

export function parseOfferCsv(text, products) {
  if (typeof text !== 'string' || !text.trim() || text.length > 1_000_000) return { items: [], errors: [{ row: 1, column: '', code: 'empty' }] };
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return { items: [], errors: [{ row: 1, column: '', code: 'format' }] };
  try { return parseOfferMatrix(parseCsvMatrix(text), products); } catch { return { items: [], errors: [{ row: 1, column: '', code: 'format' }] }; }
}

export const offerTemplateCsv = () => `\uFEFF${OFFER_HEADERS.join(',')}\r\n`;
