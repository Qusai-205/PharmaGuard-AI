export type SalesDay = { date: string; units: number; stockout: boolean };
export type InventoryBatch = { id: string; quantity: number; expiresOn: string; unitCostJod: number | null };
export type PendingReceipt = { id: string; quantity: number; arrivesOn: string; unitCostJod?: number | null };
export type SupplierOffer = {
  id: string; supplier: string; stockUnits: number; minUnits: number; leadDays: number;
  bonusUnits: number; unitPriceJod: number; discountPct: number;
  taxPct?: number; bonusBuy?: number; batchExpiresOn?: string; validUntil?: string; origin?: 'manual' | 'import';
};
export type OfferError = { row?: number; column: string; code: string; min?: number; max?: number };
export const OFFER_HEADERS: string[];
export const MAX_OFFERS_PER_PRODUCT: number;
export function offerValidOn(offer: SupplierOffer, day: string): boolean;
export function unitCost(offer: SupplierOffer, extraDiscountPct?: number): number;
export function bonusThreshold(offer: SupplierOffer): number;
export function bonusFor(offer: SupplierOffer, paid: number): number;
export function offerEffectiveUnit(offer: SupplierOffer): number;
export function offerKey(productId: string, offer: Pick<SupplierOffer, 'supplier' | 'batchExpiresOn'>): string;
export function readOffer(cells: Record<string, unknown>): { offer: Omit<SupplierOffer, 'id'>; productId: string; errors: OfferError[] };
export type OfferImport = { items: { productId: string; offer: Omit<SupplierOffer, 'id'> }[]; errors: OfferError[] };
export function parseOfferMatrix(matrix: unknown[][], products: Product[]): OfferImport;
export function parseOfferCsv(text: string, products: Product[]): OfferImport;
export function offerTemplateCsv(): string;
export type Product = {
  id: string; nameAr: string; nameEn: string; category: string;
  batches: InventoryBatch[]; pendingReceipts: PendingReceipt[]; safetyStock: number;
  sales: SalesDay[]; offers: SupplierOffer[]; stockCostJod: number | null;
  synthetic: boolean; onHand?: number;
};
export type ScenarioSettings = {
  budgetJod: number; demandPct: number; purchaseDelayDays: number;
  horizonDays: number; extraSupplierDelayDays: number; hypotheticalDiscountPct: number;
};
export type SimulationLine = {
  productId: string; nameAr: string; nameEn: string; coverDays: number; priority?: number;
  order: null | {
    supplier: string; payUnits: number; bonusUnits: number; deliveredUnits: number;
    unitPriceJod: number; effectiveUnitPriceJod: number; costJod: number;
    arrivalDays: number; need: number; formula: string; baseDiscountPct: number; hypotheticalDiscountPct: number;
    offerId?: string; origin?: 'sample' | 'manual' | 'import'; listPriceJod?: number; taxPct?: number; batchExpiresOn?: string; validUntil?: string;
  };
  omittedReason: string | null; unmetUnits: number; shortageItemDays: number;
  expiryUnits: number; expiryJod: number; unpricedExpiryUnits: number;
};
export type StrategyResult = {
  id: string; label: { ar: string; en: string }; rank: number; spendJod: number;
  remainingBudgetJod: number; unmetUnits: number; shortageItemDays: number;
  expiryUnits: number; expiryJod: number; unpricedExpiryUnits: number; lines: SimulationLine[];
};
export type SimulationResult = {
  settings: ScenarioSettings; strategies: StrategyResult[]; recommendedId: string; startDate: string;
  winnerId: string | null; verdictReason: 'no-offers' | 'no-demand' | 'unknown-cost' | 'tie' | null;
};

export const INVENTORY_STORAGE_KEY: string;
export const DRAFT_STORAGE_KEY: string;
export const HISTORY_DAYS: number;
export const DEFAULT_BUDGET_JOD: number;
export const INVENTORY_IMPORT_HEADERS: string[];
export function createSyntheticInventory(anchorDate?: string): Product[];
export function inventoryOnHand(product: Product): number;
export function validateInventory(products: Product[], anchorDate?: string): { valid: boolean; errors: string[] };
export function estimateDemand(product: Product): {
  dailyRate: number; overallAverage: number; observations: number; fallback: boolean; weekdayRates: number[];
};
export function reorderPoint(product: Product, offer?: SupplierOffer): number;
export function daysOfCover(product: Product): number;
export function estimateExpiry(product: Product, horizonDays?: number, anchorDate?: string): {
  batches: { id: string; units: number; expiresOn: string; costJod: number | null }[];
  expiryUnits: number; expiryJod: number; unpricedUnits: number;
};
export function updateOnHand(product: Product, nextOnHand: number | string): Product;
export function inventoryTemplateCsv(): string;
export function parseInventoryMatrix(matrix: unknown[][], anchorDate?: string): Product[];
export function parseInventoryCsv(text: string, anchorDate?: string): Product[];
export function getStrategies(): { id: string; label: { ar: string; en: string } }[];
export function normalizeScenario(settings?: Partial<ScenarioSettings>): ScenarioSettings;
export function runSimulation(products: Product[], settings?: Partial<ScenarioSettings>, startDate?: string): SimulationResult;
export function makeDraftFingerprint(result: SimulationResult): string;
export function toInventoryCsv(products: Product[]): string;
export function isIsoDate(value: string): boolean;
export function getTodayIso(): string;
