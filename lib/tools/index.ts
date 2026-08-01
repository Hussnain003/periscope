import 'server-only'
import { webSearch } from './search'
import { readPageTool } from './read'
import { browse } from './browse'
import { saveTeardown } from './teardown'

/** Four tools: find them, read them, drive their site, write the teardown. */
export const tools = [webSearch, readPageTool, browse, saveTeardown]
