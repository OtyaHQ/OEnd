// Retired media API: keep the URL contract, never access historical data or providers.
import { retiredMediaResponse } from '@/lib/retired-media.mjs'

export const dynamic = 'force-dynamic'
export const GET = retiredMediaResponse
export const HEAD = retiredMediaResponse
export const POST = retiredMediaResponse
export const PUT = retiredMediaResponse
export const PATCH = retiredMediaResponse
export const DELETE = retiredMediaResponse
export const OPTIONS = retiredMediaResponse
