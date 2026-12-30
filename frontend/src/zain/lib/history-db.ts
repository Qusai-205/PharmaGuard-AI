import {DRAFT_STORAGE_KEY} from '../inventory-engine.js'
import type {Draft} from './history-model'
export function readDrafts():Draft[]{
 try {
  const list=JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY)||'[]')
  return Array.isArray(list)?list.filter(d=>d?.id && Array.isArray(d.lines)&&d.lines.every((l:any)=>l && typeof l==='object')):[]
 }catch{return []}
}
