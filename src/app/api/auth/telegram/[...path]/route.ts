import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

function disabled() {
  return NextResponse.json({
    error: 'Telegram authentication and account linking are disabled. Telegram is for announcements, release posts and notifications only.',
    code: 'TELEGRAM_AUTH_DISABLED',
  }, { status: 410, headers: { 'Cache-Control': 'no-store' } })
}

export const GET = disabled
export const POST = disabled
export const PUT = disabled
export const PATCH = disabled
export const DELETE = disabled
