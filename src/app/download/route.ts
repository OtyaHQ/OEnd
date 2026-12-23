import { NextRequest, NextResponse } from 'next/server'

// Generic public download information belongs to Otya Client.
// Explicit old media download URLs remain on the legacy recovery surface.
export async function GET(_req: NextRequest) {
  return NextResponse.redirect(
    'https://otya.site/apps/',
    { status: 302 }
  )
}
