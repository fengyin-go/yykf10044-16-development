import type { EntryRow } from '@/data/types'

import * as plot from './plot'
import * as seedling from './seedling'
import * as growth from './growth'
import * as pest from './pest'
import * as soil from './soil'
import * as photo from './photo'
import * as evidence from './evidence'
import * as water from './water'
import * as fertilizer from './fertilizer'
import * as transplant from './transplant'
import * as death from './death'
import * as species from './species'
import * as supplier from './supplier'
import * as zone from './zone'
import * as climate from './climate'
import * as pruning from './pruning'
import * as stake from './stake'
import * as mulch from './mulch'
import * as root from './root'
import * as canopy from './canopy'
import * as seed from './seed'

// 各模块必须提供校验与动作目标；派生列、动作守卫、动作回写与专属导出按需实现。
export type DomainModule = {
  validate: (values: Record<string, string>) => string[]
  actionTarget: (action: string) => string | undefined
  decorateRows?: (rows: EntryRow[]) => EntryRow[]
  actionGuard?: (row: EntryRow, action: string) => string | null
  onAction?: (row: EntryRow, action: string) => Record<string, string> | null
  buildExport?: (
    rows: EntryRow[],
    filters: Record<string, string>,
    mode: string,
  ) => { filename: string; content: string }
}

const DOMAINS: Record<string, DomainModule> = {
  plot,
  seedling,
  growth,
  pest,
  soil,
  photo,
  evidence,
  water,
  fertilizer,
  transplant,
  death,
  species,
  supplier,
  zone,
  climate,
  pruning,
  stake,
  mulch,
  root,
  canopy,
  seed,
}

export function domainFor(key: string): DomainModule {
  const domain = DOMAINS[key]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
