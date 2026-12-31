import {Exposure} from '../../Enhancements'
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, ClipboardCheck, FileDown, Info, ShoppingCart, Star, X } from 'lucide-react';
import {
  DEFAULT_BUDGET_JOD, DRAFT_STORAGE_KEY, getStrategies, makeDraftFingerprint, runSimulation,
  type Product, type ScenarioSettings, type SimulationLine, type StrategyResult,
} from '../inventory-engine.js';
import { readDrafts } from '../lib/history-db';
import { sampleOf, type Draft as LocalDraft } from '../lib/history-model';

type Language = 'ar' | 'en';
export type Preset = 'steady' | 'tightBudget' | 'demandSurge' | 'delayedSupply' | 'custom';

export const labels = {
  en: {
    title: 'What if?', subtitle: 'Compare local purchase scenarios against the same saved stock and demand history.',
    disclaimer: 'Numeric scenario model only. No chatbot, treatment advice or external order placement.',
    budget: 'Budget (JOD)', demand: 'Demand change', delay: 'Purchase delay (days)',
    horizon: 'Planning horizon (days)', supplierDelay: 'Extra supplier delay (days)',
    discount: 'Additional hypothetical discount', baseline: 'Steady demand', tight: 'Tight budget',
    surge: 'Demand \u2066+30%\u2069', delayed: 'Supplier delay', custom: 'Custom',
    compare: 'Strategy comparison', recommended: 'Best ranked result', rank: 'Rank',
    unmet: 'Unmet units', itemDays: 'Shortage item-days', expiry: 'Expiry loss',
    spend: 'Spend', remaining: 'Budget remaining', orders: 'Planned lines',
    buyNow: 'Buy now', lowestPrice: 'Lowest effective price', defer: 'Defer purchase', noOrder: 'No order',
    product: 'Product', cover: 'Days cover', supplier: 'Supplier', buy: 'Paid units',
    bonus: 'Bonus units', arrival: 'Arrival', lineCost: 'Line cost', result: 'Expected result',
    formula: 'Line formula', omitted: 'Why not ordered', noLine: 'No purchase needed for the horizon.',
    explain: 'How this comparison works',
    explainText: 'Demand uses observed non-stockout days only. Real zero-sales days remain in the sample. Weekday averages are shrunk toward the overall mean; fewer than 14 available observations use the overall mean. The reorder point is ceil(daily rate × supplier lead time) + safety stock. Current batches are consumed FEFO, known receipts arrive on their dates, and each supplier offer respects available stock, minimum quantity, lead time, bonus units and price. Lowest effective price divides discounted spend by paid plus bonus units. Order quantity covers the unmet demand after arrival plus safety stock at the end of the horizon; one offer is used per product. Assumptions: the bonus repeats for every full minimum lot and comes out of supplier stock; new deliveries do not expire within the horizon.',
    rankText: 'Ranked by unmet units, then expiry loss in JOD, then spend. A lower number is better.',
    noPrice: 'Unpriced expiry units are shown separately and are not assigned an invented value.',
    review: 'Review selected plan locally', confirm: 'Confirm local draft', cancel: 'Cancel review',
    duplicate: 'This exact scenario and strategy already has a local draft.',
    draftSaved: 'Local draft saved. No supplier was contacted and no stock was changed.',
    draftError: 'Could not save this draft in browser storage.',
    reviewTitle: 'Review before saving', localOnly: 'This saves a plan snapshot in this browser only. It does not place or send an order.',
    export: 'Export selected plan CSV', draftCount: 'Saved local drafts',
    savedDrafts: 'Saved draft snapshots', emptyDrafts: 'No draft snapshots saved yet.',
    customHelp: 'Changes to any setting select Custom.',
    demandZero: 'Demand is set to zero; no units are forecast.',
    noOffer: 'No supplier offer or verified price', noStock: 'Supplier stock is below its minimum',
    late: 'Arrival is beyond the planning horizon', budgetReason: 'Budget is below the supplier minimum',
    covered: 'Current stock and receipts cover the horizon', selected: 'Selected comparison',
    hypothetical: 'hypothetical', baseDiscount: 'offer discount',
    costFormula: 'paid units × offer price × (1 − offer discount) × (1 − additional discount)',
    days: 'days', units: 'units', jod: 'JOD',
  },
  ar: {
    title: 'ماذا لو؟', subtitle: 'قارن سيناريوهات الشراء مع المخزون وسجل الطلب المحفوظين محلياً.',
    disclaimer: 'محاكاة رقمية فقط. لا محادثة آلية ولا نصائح علاجية ولا تنفيذ طلبات خارجية.',
    budget: 'الميزانية (د.أ)', demand: 'تغير الطلب', delay: 'تأخير الشراء (يوم)',
    horizon: 'مدة التخطيط (يوم)', supplierDelay: 'تأخير إضافي للمورد (يوم)',
    discount: 'خصم افتراضي إضافي', baseline: 'طلب معتدل', tight: 'ميزانية محدودة',
    surge: 'زيادة الطلب \u2066+30%\u2069', delayed: 'تأخر المورد', custom: 'مخصص',
    compare: 'مقارنة الخطط', recommended: 'أفضل نتيجة مرتبة', rank: 'الترتيب',
    unmet: 'وحدات غير متوفرة', itemDays: 'أيام-منتج نقص', expiry: 'خسارة الانتهاء',
    spend: 'الإنفاق', remaining: 'المتبقي من الميزانية', orders: 'بنود مقترحة',
    buyNow: 'الشراء الآن', lowestPrice: 'أقل سعر فعلي', defer: 'تأجيل الشراء', noOrder: 'دون طلب',
    product: 'المنتج', cover: 'أيام التغطية', supplier: 'المورد', buy: 'وحدات مدفوعة',
    bonus: 'وحدات مجانية', arrival: 'الوصول', lineCost: 'تكلفة البند', result: 'النتيجة المتوقعة',
    formula: 'معادلة البند', omitted: 'سبب عدم الطلب', noLine: 'لا حاجة للشراء خلال مدة التخطيط.',
    explain: 'طريقة المقارنة',
    explainText: 'يستخدم تقدير الطلب الأيام المتاحة فقط، مع استبعاد أيام نفاد المخزون والإبقاء على أيام المبيعات الصفرية الفعلية. تُقلّص متوسطات أيام الأسبوع باتجاه المتوسط العام؛ وأقل من 14 مشاهدة متاحة يستخدم المتوسط العام. حد إعادة الطلب = ceil(المعدل اليومي × مهلة المورد) + مخزون الأمان. تُستهلك الدفعات حسب الأقرب انتهاءً، وتصل الشحنات المعروفة في موعدها، ويُقيّد كل عرض بمخزونه وحده الأدنى ومهلته والمجاني والسعر. السعر الفعلي يقسم التكلفة بعد الخصم على الوحدات المدفوعة والمجانية. كمية الطلب تغطي النقص بعد الوصول مع مخزون الأمان في نهاية المدة، بعرض واحد لكل منتج. افتراضات: يتكرر المجاني لكل دفعة حد أدنى كاملة ويُخصم من مخزون المورد، ولا تنتهي صلاحية التوريدات الجديدة خلال مدة التخطيط.',
    rankText: 'الترتيب حسب وحدات النقص، ثم خسارة الانتهاء بالدينار، ثم الإنفاق. الرقم الأقل أفضل.',
    noPrice: 'تظهر وحدات الانتهاء التي لا نعرف تكلفتها منفصلة، دون اختراع قيمة.',
    review: 'مراجعة الخطة محلياً', confirm: 'تأكيد المسودة المحلية', cancel: 'إلغاء المراجعة',
    duplicate: 'توجد مسودة محلية مطابقة لهذا السيناريو والخيار.',
    draftSaved: 'حُفظت المسودة محلياً. لم نتواصل مع مورد ولم يتغير المخزون.',
    draftError: 'تعذر حفظ المسودة في تخزين المتصفح.',
    reviewTitle: 'راجع الخطة قبل الحفظ', localOnly: 'يحفظ هذا ملخصاً محلياً في هذا المتصفح فقط. لا يرسل طلباً ولا ينفذه.',
    export: 'تصدير الخطة المحددة CSV', draftCount: 'المسودات المحلية المحفوظة',
    savedDrafts: 'ملخصات المسودات المحفوظة', emptyDrafts: 'لا توجد مسودات محفوظة بعد.',
    customHelp: 'أي تعديل على الإعدادات يختار السيناريو المخصص.',
    demandZero: 'الطلب مضبوط على صفر؛ لا توجد وحدات متوقعة.',
    noOffer: 'لا يوجد عرض مورد أو سعر موثوق', noStock: 'مخزون المورد أقل من الحد الأدنى',
    late: 'الوصول بعد مدة التخطيط', budgetReason: 'الميزانية أقل من الحد الأدنى للمورد',
    covered: 'المخزون الحالي والاستلامات تغطي مدة التخطيط', selected: 'المقارنة المحددة',
    hypothetical: 'افتراضي', baseDiscount: 'خصم العرض',
    costFormula: 'الوحدات المدفوعة × سعر العرض × (1 − خصم العرض) × (1 − الخصم الإضافي)',
    days: 'يوم', units: 'وحدة', jod: 'د.أ',
  },
};

export const presetSettings: Record<Exclude<Preset, 'custom'>, ScenarioSettings> = {
  steady: { budgetJod: DEFAULT_BUDGET_JOD, demandPct: 0, purchaseDelayDays: 7, horizonDays: 14, extraSupplierDelayDays: 0, hypotheticalDiscountPct: 0 },
  tightBudget: { budgetJod: 120, demandPct: 0, purchaseDelayDays: 7, horizonDays: 14, extraSupplierDelayDays: 0, hypotheticalDiscountPct: 0 },
  demandSurge: { budgetJod: DEFAULT_BUDGET_JOD, demandPct: 30, purchaseDelayDays: 7, horizonDays: 14, extraSupplierDelayDays: 0, hypotheticalDiscountPct: 0 },
  delayedSupply: { budgetJod: DEFAULT_BUDGET_JOD, demandPct: 0, purchaseDelayDays: 7, horizonDays: 14, extraSupplierDelayDays: 7, hypotheticalDiscountPct: 0 },
};

// Drafts trashed in History stay stored but are neither listed nor counted as duplicates.
const loadDrafts = () => readDrafts().filter((draft) => draft && !draft.trashed);
const jod = (amount: number, lang: Language) => `${amount.toFixed(2)} ${lang === 'ar' ? 'د.أ' : 'JOD'}`;
const metric = (amount: number) => Number.isFinite(amount) ? amount.toFixed(1) : '∞';


const extra = {
  en: {
    noWinner: 'No plan is named best', priority: 'Priority', reason: 'Why', effective: 'Effective price / unit', unknown: 'units of unknown cost',
    reasons: { 'no-offers': 'At least one product running short has no usable supplier offer.', 'no-demand': 'Demand history is missing for at least one product.', 'unknown-cost': 'Some expiring units have no recorded cost, so expiry loss cannot be compared.', tie: 'The leading plans show the same shortage, expiry loss and spend.' },
    zero: 'The budget is zero, so no plan can buy anything.', covers: (cover: string, need: number) => `Stock lasts ${cover} days; ${need} units needed including safety stock`,
    partly: 'Only partly covered (budget or supplier quantity)', supplierCsv: 'CSV for', origin: { sample: 'Synthetic sample', manual: 'Added by you', import: 'Imported offer' },
    expiryDate: 'Batch expiry', validUntil: 'Offer valid until',
  },
  ar: {
    noWinner: 'لا توجد خطة موصوفة بالأفضل', priority: 'الأولوية', reason: 'السبب', effective: 'السعر الفعلي للوحدة', unknown: 'وحدة مجهولة التكلفة',
    reasons: { 'no-offers': 'منتج واحد على الأقل معرض للنقص دون عرض مورد صالح.', 'no-demand': 'سجل الطلب ناقص لمنتج واحد على الأقل.', 'unknown-cost': 'بعض الوحدات المنتهية بلا تكلفة مسجلة، فلا يمكن مقارنة خسارة الانتهاء.', tie: 'الخطط المتقدمة متساوية في النقص وخسارة الانتهاء والإنفاق.' },
    zero: 'الميزانية صفر، فلا تشتري أي خطة شيئاً.', covers: (cover: string, need: number) => `المخزون يكفي ${cover} يوم؛ المطلوب ${need} وحدة مع مخزون الأمان`,
    partly: 'تغطية جزئية (الميزانية أو كمية المورد)', supplierCsv: 'CSV للمورد', origin: { sample: 'عينة اصطناعية', manual: 'أضفته أنت', import: 'عرض مستورد' },
    expiryDate: 'انتهاء الدفعة', validUntil: 'العرض صالح حتى',
  },
};

function downloadPlanCsv(result: StrategyResult, settings: ScenarioSettings, lang: Language, supplier?: string) {
  const headers = ['sku', 'product_ar', 'product_en', 'priority', 'cover_days', 'supplier', 'offer_origin', 'paid_units', 'bonus_units', 'arrival_days', 'unit_price_excl_tax_jod', 'discount_pct', 'tax_pct', 'batch_expiry', 'offer_valid_until', 'effective_unit_price_jod', 'line_cost_jod', 'unmet_units', 'shortage_item_days', 'expiry_units', 'expiry_loss_jod', 'unpriced_expiry_units', 'formula', 'omitted_reason'];
  const quote = (value: unknown) => {
    let text = value == null ? '' : String(value);
    if (typeof value === 'string' && /^\s*[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = result.lines.filter((line) => supplier === undefined || line.order?.supplier === supplier).map((line) => [
    line.productId, line.nameAr, line.nameEn, line.priority,
    Number.isFinite(line.coverDays) ? line.coverDays.toFixed(2) : 'infinity',
    line.order?.supplier ?? '', line.order?.origin ?? '', line.order?.payUnits ?? 0, line.order?.bonusUnits ?? 0,
    line.order?.arrivalDays ?? '', line.order?.listPriceJod?.toFixed(3) ?? '', line.order?.baseDiscountPct ?? '', line.order?.taxPct ?? '',
    line.order?.batchExpiresOn ?? '', line.order?.validUntil ?? '', line.order?.effectiveUnitPriceJod.toFixed(3) ?? '',
    line.order?.costJod.toFixed(3) ?? '', line.unmetUnits.toFixed(2), line.shortageItemDays,
    line.expiryUnits.toFixed(2), line.expiryJod.toFixed(3), line.unpricedExpiryUnits.toFixed(2),
    line.order?.formula ?? '', line.omittedReason ?? '',
  ]);
  const content = [
    `scenario,${quote(result.id)}`,
    `budget_jod,${quote(settings.budgetJod)}`,
    `demand_change_pct,${settings.demandPct}`,
    `horizon_days,${quote(settings.horizonDays)}`,
    `hypothetical_discount_pct,${quote(settings.hypotheticalDiscountPct)}`,
    ...(supplier === undefined ? [] : [`supplier,${quote(supplier)}`]),
    '',
    headers.map(quote).join(','),
    ...lines.map((line) => line.map(quote).join(',')),
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `pharmaguard-what-if-${result.id}${supplier === undefined ? '' : '-supplier'}-${lang}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function localizeOmission(reason: string | null, t: typeof labels.en, lang: Language, horizon: number) {
  if (!reason) return t.noLine;
  if (reason.startsWith('no supplier offers')) return t.noOffer;
  if (reason.startsWith('offer validity')) return lang === 'ar' ? 'انتهت صلاحية العرض قبل يوم الطلب' : 'Offer validity ends before the order day';
  if (reason.startsWith('batch expires')) return lang === 'ar' ? 'تنتهي الدفعة قبل وصولها' : 'The batch expires before it could arrive';
  if (reason.includes('supplier stock is below minimum') || reason.includes('supplier minimum exceeds available stock')) return t.noStock;
  if (reason.includes('arrival after')) return `${t.late} (${horizon} ${t.days})`;
  if (reason.includes('budget below')) return t.budgetReason;
  if (reason.includes('cover the horizon')) return t.covered;
  if (reason.startsWith('no-order')) return lang === 'ar' ? 'هذا خيار المقارنة دون طلب.' : 'This is the no-order comparison.';
  return lang === 'ar' ? 'تعذّر إنشاء طلب مطابق لقيود هذا المنتج.' : reason;
}

function Stat({ title, value, suffix, bar, color = 'teal' }: { title: string; value: string; suffix?: string; bar: number; color?: string }) {
  return <div className="scenario-stat"><span>{title}</span><strong>{value}{suffix && <small> {suffix}</small>}</strong>
    <div className="scenario-bar-track"><span className={`scenario-bar ${color}`} style={{ width: `${Math.max(0, Math.min(100, bar))}%` }} /></div>
  </div>;
}


/** Four plans from the shared engine. Everything shown is derived from the current products and settings. */
export function PlanBoard({ products, lang, settings, draftsVersion, onDraftSaved }: {
  products: Product[]; lang: Language; settings: ScenarioSettings; draftsVersion: number; onDraftSaved: () => void;
}) {
  const t = labels[lang];
  const x = extra[lang];
  const [picked, setPicked] = useState('');
  // Review and save messages belong to one exact plan; any change drops them.
  const [reviewOf, setReviewOf] = useState('');
  const [savedOf, setSavedOf] = useState('');
  const [drafts, setDrafts] = useState<LocalDraft[]>(loadDrafts);
  const [draftError, setDraftError] = useState('');
  useEffect(() => { setDrafts(loadDrafts()); }, [draftsVersion]);
  const key = JSON.stringify(settings);
  const simulation = useMemo(() => runSimulation(products, settings), [products, key]);
  useEffect(()=>setPicked(''),[key,products])
  const selectedId=picked||simulation.winnerId||'buyNow'
  const selected = simulation.strategies.find((strategy) => strategy.id === selectedId) || simulation.strategies[0];
  const winner = simulation.strategies.find((strategy) => strategy.id === simulation.winnerId);
  const max = (key: 'spendJod' | 'expiryJod' | 'unmetUnits' | 'shortageItemDays') => Math.max(1, ...simulation.strategies.map((strategy) => strategy[key]));
  const maxSpend = max('spendJod'), maxShortage = max('unmetUnits');
  const fingerprint = `${makeDraftFingerprint(simulation)}:${selected.id}`;
  const reviewing = reviewOf === fingerprint;
  const duplicate = drafts.some((draft) => draft.fingerprint === fingerprint);
  const strategies = getStrategies();
  const planned = selected.lines.filter((line) => line.order);
  const suppliers = [...new Set(planned.map((line) => line.order!.supplier))];
  const ordered = [...selected.lines].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  const title = (line: SimulationLine) => lang === 'ar' ? line.nameAr : line.nameEn;
  const expiryText = (strategy: StrategyResult) => `${jod(strategy.expiryJod, lang)}${strategy.unpricedExpiryUnits > 0 ? ` + ${strategy.unpricedExpiryUnits.toFixed(1)} ${x.unknown}` : ''}`;
  const why = (line: SimulationLine) => !line.order ? localizeOmission(line.omittedReason, t, lang, settings.horizonDays)
    : `${x.covers(metric(line.coverDays), line.order.need)}${line.order.deliveredUnits < line.order.need ? ` · ${x.partly}` : ''}`;
  const confirmLocalDraft = () => {
    // Read storage again so a double click cannot save twice.
    if (duplicate || loadDrafts().some((draft) => draft.fingerprint === fingerprint)) return;
    setDraftError('');
    const draft: LocalDraft = {
      id: `draft-${Date.now()}`, fingerprint, createdAt: new Date().toISOString(), strategyId: selected.id,
      settings: { ...simulation.settings }, lines: selected.lines,
      // Sample stock priced with your own offers is mixed data, not a pure sample.
      sample: sampleOf(products) === 'sample' && planned.some((line) => line.order!.origin !== 'sample') ? 'mixed' : sampleOf(products),
    };
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify([draft, ...readDrafts()]));
      setDrafts(loadDrafts());
      setReviewOf('');
      setSavedOf(fingerprint);
      onDraftSaved();
    } catch {
      setDraftError(t.draftError);
    }
  };
  return <>
    <div className="scenario-section-heading comparison-heading"><div><h2>{t.compare}</h2><p>{t.rankText}</p></div>
      {winner ? <span className="scenario-best-badge" data-testid="scenario-verdict"><Check size={14} />{t.recommended}: {winner.label[lang]}</span>
        : <span className="scenario-no-winner" role="status" data-testid="scenario-verdict"><Info size={14} />{x.noWinner}: {settings.budgetJod === 0 && simulation.verdictReason === 'tie' ? x.zero : x.reasons[simulation.verdictReason!]}</span>}</div>
    {winner&&<p className="model-info">{lang==='ar'?'سبب الاختيار مقارنة بالبديل التالي':'Deciding difference vs runner-up'} · {simulation.strategies[1].label[lang]} · {winner.unmetUnits.toFixed(1)!==simulation.strategies[1].unmetUnits.toFixed(1)?t.unmet+' '+metric(winner.unmetUnits)+' / '+metric(simulation.strategies[1].unmetUnits):winner.expiryJod.toFixed(2)!==simulation.strategies[1].expiryJod.toFixed(2)?t.expiry+' '+expiryText(winner)+' / '+expiryText(simulation.strategies[1]):t.spend+' '+jod(winner.spendJod,lang)+' / '+jod(simulation.strategies[1].spendJod,lang)}</p>}
    <details className="panel pg-panel" style={{padding:18}}><summary>{lang==='ar'?'قارن الخطط الأربع واختر بديلًا':'Compare all four plans and select one'}</summary>
    <section className="scenario-comparison-grid" aria-label={t.compare}>
      {simulation.strategies.map((strategy) => <button type="button" key={strategy.id}
        className={`scenario-card ${selectedId === strategy.id ? 'selected' : ''} ${strategy.id === simulation.winnerId ? 'best' : ''}`}
        onClick={() => setPicked(strategy.id)}
        aria-pressed={selectedId === strategy.id} data-testid={`scenario-compare-${strategy.id}`}>
        <span className="scenario-card-top"><b>{strategy.label[lang]}</b>{winner && <span>#{strategy.rank}</span>}</span>
        <span className="scenario-tags">
          {strategy.id === simulation.winnerId && <em className="tag-best"><Star size={12} />{t.recommended}</em>}
          {selectedId === strategy.id && <em className="tag-selected"><Check size={12} />{lang === 'ar' ? 'محدد' : 'Selected'}</em>}
        </span>
        <span className="scenario-card-values">
          {[
            { key: 'unmet', label: t.unmet, value: metric(strategy.unmetUnits), share: strategy.unmetUnits / maxShortage, color: 'coral' },
            { key: 'expiry', label: t.expiry, value: expiryText(strategy), share: strategy.expiryJod / max('expiryJod'), color: 'gold' },
            { key: 'spend', label: t.spend, value: jod(strategy.spendJod, lang), share: strategy.spendJod / maxSpend, color: '' },
            { key: 'remaining', label: t.remaining, value: jod(strategy.remainingBudgetJod, lang), share: strategy.remainingBudgetJod / Math.max(1, settings.budgetJod), color: 'blue' },
            { key: 'item-days', label: t.itemDays, value: String(strategy.shortageItemDays), share: strategy.shortageItemDays / max('shortageItemDays'), color: 'coral' },
          ].map((item) => <span className="scenario-card-stat" key={item.key}>
            <span>{item.label}</span><strong data-testid={`plan-${strategy.id}-${item.key}`}>{item.value}</strong>
            <span className="scenario-bar-track" aria-hidden="true"><span className={`scenario-bar ${item.color}`} style={{ width: `${Math.min(100, item.share * 100)}%` }} /></span>
          </span>)}
        </span>
      </button>)}
    </section>
    </details>
    <Exposure products={products} plans={simulation.strategies} lang={lang} selected={selectedId}/>
    <p className="scenario-small-note">{t.noPrice}</p>
    {selected && <>
      <section className="scenario-summary panel" data-testid="scenario-selected-summary">
        <div className="scenario-summary-head"><div><div className="flow-label">{t.selected}</div><h2>{selected.label[lang]}</h2></div>
          {winner && <span className="scenario-best-badge">{t.rank} #{selected.rank}</span>}</div>
        <div className="scenario-summary-grid">
          <Stat title={t.unmet} value={metric(selected.unmetUnits)} suffix={t.units} bar={selected.unmetUnits / maxShortage * 100} color="coral" />
          <Stat title={t.itemDays} value={String(selected.shortageItemDays)} suffix={t.days} bar={selected.shortageItemDays / max('shortageItemDays') * 100} color="gold" />
          <Stat title={t.expiry} value={jod(selected.expiryJod, lang)} suffix={selected.unpricedExpiryUnits > 0 ? `+ ${selected.unpricedExpiryUnits.toFixed(1)} ${x.unknown}` : ''} bar={selected.expiryJod / max('expiryJod') * 100} color="coral" />
          <Stat title={t.spend} value={jod(selected.spendJod, lang)} bar={selected.spendJod / maxSpend * 100} />
          <Stat title={t.remaining} value={jod(selected.remainingBudgetJod, lang)} bar={selected.remainingBudgetJod / Math.max(1, settings.budgetJod) * 100} color="blue" />
          <Stat title={t.orders} value={`\u2066${selected.lines.filter((line) => line.order).length} / ${products.length}\u2069`} suffix="" bar={selected.lines.filter((line) => line.order).length / Math.max(1, products.length) * 100} color="blue" />
        </div>
      </section>
      {settings.demandPct === -100 && <p className="simulator-notice compact"><Info size={16} />{t.demandZero}</p>}
      <section className="panel scenario-lines">
        <div className="scenario-section-heading"><h2>{t.result}</h2><span>{selected.lines.filter((line) => line.order).length} {t.orders}</span></div>
        <div className="scenario-table-wrap" tabIndex={0} role="region" aria-label={t.result}><table className="scenario-table">
          <thead><tr><th>{x.priority}</th><th>{t.product}</th><th>{t.cover}</th><th>{t.supplier}</th><th>{t.buy}</th><th>{t.bonus}</th><th>{x.effective}</th><th>{t.arrival}</th><th>{t.lineCost}</th><th>{t.unmet}</th><th>{t.expiry}</th><th>{x.reason}</th></tr></thead>
          <tbody>{ordered.map((line) => <tr key={line.productId} data-testid={`scenario-line-${selected.id}-${line.productId}`}>
            <td>{line.priority}</td>
            <td><b>{title(line)}</b><small>{line.productId}</small></td>
            <td>{Number.isFinite(line.coverDays) ? line.coverDays.toFixed(1) : '∞'}</td>
            <td>{line.order ? <>{line.order.supplier}<small>{x.origin[line.order.origin ?? 'sample']}</small></> : '—'}</td>
            <td>{line.order?.payUnits ?? '—'}</td><td>{line.order?.bonusUnits ?? '—'}</td>
            <td>{line.order ? <bdi dir="ltr">{line.order.effectiveUnitPriceJod.toFixed(3)} JOD</bdi> : '—'}</td>
            <td>{line.order ? `${line.order.arrivalDays} ${t.days}` : '—'}</td>
            <td>{line.order ? jod(line.order.costJod, lang) : '—'}</td>
            <td>{line.unmetUnits.toFixed(1)} <small>{line.shortageItemDays} {t.days}</small></td>
            <td>{line.expiryUnits.toFixed(1)} <small>{jod(line.expiryJod, lang)}{line.unpricedExpiryUnits > 0 && ` + ${line.unpricedExpiryUnits.toFixed(1)} ${x.unknown}`}</small></td>
            <td className="scenario-reason">{why(line)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <section className="scenario-formula-grid">
        {ordered.filter((line) => line.order).map((line) => <article className="scenario-formula panel" key={line.productId}>
          <h3>{lang === 'ar' ? line.nameAr : line.nameEn}<span>{line.productId}</span></h3>
          <p>{t.formula}: <bdi>{lang === 'ar'
            ? `الحاجة = تقريب للأعلى (النقص بعد اليوم ${line.order?.arrivalDays} + مخزون الأمان − رصيد نهاية المدة) = ${line.order?.need}؛ المدفوع ${line.order?.payUnits} + المجاني ${line.order?.bonusUnits}`
            : `need = ceil(unmet from day ${line.order?.arrivalDays} + safety − end stock) = ${line.order?.need}; paid ${line.order?.payUnits} + bonus ${line.order?.bonusUnits}`}</bdi></p>
          <p>{t.costFormula}: <bdi dir="ltr">{line.order?.payUnits} × {line.order?.listPriceJod?.toFixed(3)} × (1 − {line.order?.baseDiscountPct}%) × (1 − {line.order?.hypotheticalDiscountPct}%) × (1 + {line.order?.taxPct}%) = {line.order?.costJod.toFixed(3)} JOD</bdi></p>
          <p>{x.expiryDate}: <bdi dir="ltr">{line.order?.batchExpiresOn ?? '—'}</bdi> · {x.validUntil}: <bdi dir="ltr">{line.order?.validUntil ?? '—'}</bdi></p>
          <p>{lang === 'ar' ? 'السعر الفعلي لكل وحدة مستلمة' : 'Effective cost per delivered unit'}: <bdi dir="ltr">{line.order?.effectiveUnitPriceJod.toFixed(3)} JOD</bdi></p>
        </article>)}
      </section>
      <section className="panel scenario-omissions">
        <h2><AlertTriangle size={17} />{t.omitted}</h2>
        <div>{selected.lines.filter((line) => !line.order).map((line) => <div className="scenario-omission" key={line.productId}>
          <b>{lang === 'ar' ? line.nameAr : line.nameEn}</b><span>{localizeOmission(line.omittedReason, t, lang, settings.horizonDays)}</span>
        </div>)}</div>
      </section>
      <details className="scenario-explanation panel">
        <summary><Info size={16} />{t.explain}</summary>
        <p>{t.explainText}</p>
        <p>{t.rankText}</p>
      </details>
      <div className="scenario-actions">
        <button type="button" className="primary-button" onClick={() => { setReviewOf(fingerprint); setSavedOf(''); setDraftError(''); }}
          data-testid="scenario-review"><ClipboardCheck size={17} />{t.review}</button>
        <button type="button" className="small-button" onClick={() => downloadPlanCsv(selected, settings, lang)}
          data-testid="scenario-export"><FileDown size={16} />{t.export}</button>
        {suppliers.map((supplier) => <button type="button" className="small-button" key={supplier} onClick={() => downloadPlanCsv(selected, settings, lang, supplier)}
          data-testid="scenario-export-supplier"><FileDown size={16} />{x.supplierCsv}: {supplier}</button>)}
        <span>{t.draftCount}: {drafts.length}</span>
      </div>
      {reviewing && <section className="scenario-review panel" data-testid="scenario-draft-review">
        <div className="scenario-review-head"><div><h2>{t.reviewTitle}</h2><p>{t.localOnly}</p></div>
          <button type="button" className="quiet-button" onClick={() => setReviewOf('')} aria-label={t.cancel}><X size={17} /></button></div>
        <div className="scenario-review-summary"><b>{selected.label[lang]}</b><span>{selected.lines.filter((line) => line.order).length} {t.orders}</span>
          <span>{jod(selected.spendJod, lang)} · {metric(selected.unmetUnits)} {t.unmet}</span></div>
        <ul className="issue-list" data-testid="scenario-review-lines">{ordered.filter((line) => line.order).map((line) => <li key={line.productId}>
          <span>{title(line)} · {line.order!.supplier} · <bdi dir="ltr">{line.order!.payUnits} + {line.order!.bonusUnits}</bdi></span><strong>{jod(line.order!.costJod, lang)}</strong></li>)}</ul>
        {duplicate && <p className="inventory-inline-error" role="alert">{t.duplicate}</p>}
        <button type="button" className="primary-button" disabled={duplicate}
          onClick={confirmLocalDraft} data-testid="scenario-confirm-draft"><Check size={16} />{t.confirm}</button>
      </section>}
      {savedOf === fingerprint && <div className="inventory-status" role="status" data-testid="scenario-draft-status">{t.draftSaved}</div>}
      {draftError && <div className="alert-error" role="alert">{draftError}</div>}
      <section className="panel saved-draft-list"><h2><ShoppingCart size={17} />{t.savedDrafts}</h2>
        {drafts.length ? <div>{drafts.slice(0, 5).map((draft) => {
          const strategy = strategies.find((entry) => entry.id === draft.strategyId);
          return <div className="saved-draft-row" key={draft.id}><span>{strategy?.label[lang] || draft.strategyId}</span>
            <span>{new Date(draft.createdAt).toLocaleString(lang === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB')}</span>
            <strong>{jod(draft.lines.filter((line) => line.order).reduce((total, line) => total + (line.order?.costJod || 0), 0), lang)}</strong></div>;
        })}</div> : <p>{t.emptyDrafts}</p>}
      </section>
    </>}
  </>;
}
