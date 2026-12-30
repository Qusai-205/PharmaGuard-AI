import type { Product, ScenarioSettings, SimulationLine } from '../inventory-engine.js'
export type Draft = {id:string; fingerprint:string; createdAt:string; strategyId:string; settings:ScenarioSettings;lines:SimulationLine[]; sample?:'sample'|'mixed'|'import'; trashed?:boolean}
export const sampleOf=(products:Product[])=>products.every(p=>p.synthetic)?'sample' as const:'import' as const
