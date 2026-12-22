'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'

type Abi = 'arm64' | 'arm32' | 'unknown'
const DOWNLOAD_PAGE = 'https://otya.site/download/omy-play'
const TAG_RE = /^v\d+\.\d+\.\d+\+[1-9]\d*$/
type VersionData = { tag?: string; published?: boolean; version?: string; versionCode?: number; date?: string; changelog?: string }
type LatestReleaseEnvelope = { data?: { tag?: string; available?: boolean; version?: string; versionCode?: number; releaseNotes?: string; publishedAt?: string } }
type UAData = { getHighEntropyValues?: (hints:string[])=>Promise<{architecture?:string;bitness?:string}> }


async function detectDevice(): Promise<{isAndroid:boolean;abi:Abi}> {
  if (typeof navigator === 'undefined') return {isAndroid:false,abi:'unknown'}
  const ua=navigator.userAgent
  const isAndroid=/android/i.test(ua)
  if(!isAndroid)return {isAndroid:false,abi:'unknown'}
  if(/arm64|aarch64|armv8/i.test(ua))return {isAndroid:true,abi:'arm64'}
  if(/armv7|armeabi/i.test(ua))return {isAndroid:true,abi:'arm32'}
  try{
    const uaData=(navigator as Navigator & {userAgentData?:UAData}).userAgentData
    const values=await uaData?.getHighEntropyValues?.(['architecture','bitness'])
    const architecture=values?.architecture?.toLowerCase()??''
    const bitness=values?.bitness??''
    if(/arm64|aarch64/.test(architecture)||(architecture==='arm'&&bitness==='64'))return {isAndroid:true,abi:'arm64'}
    if(architecture==='arm'&&bitness==='32')return {isAndroid:true,abi:'arm32'}
  }catch{}
  return {isAndroid:true,abi:'unknown'}
}

export function DownloadPageClient() {
  const [abi,setAbi]=useState<Abi>('unknown')
  const [isAndroid,setIsAndroid]=useState(false)
  const [deviceChecked,setDeviceChecked]=useState(false)
  const [release,setRelease]=useState<VersionData|null>(null)
  const [loading,setLoading]=useState(true)
  const [loadError,setLoadError]=useState('')
  const [loadAttempt,setLoadAttempt]=useState(0)
  const [status,setStatus]=useState<'idle'|'started'>('idle')
  const [error,setError]=useState('')
  const [shareStatus,setShareStatus]=useState('')

  useEffect(()=>{
    let active=true
    void detectDevice().then(device=>{if(active){setIsAndroid(device.isAndroid);setAbi(device.abi);setDeviceChecked(true)}})
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),10000)
    setLoading(true);setLoadError('')
    fetch('/api/omy-play/latest',{cache:'no-store',signal:controller.signal})
      .then((r): LatestReleaseEnvelope | Promise<LatestReleaseEnvelope> => r.status === 410 ? { data: { available: false } } : r.ok ? r.json() as Promise<LatestReleaseEnvelope> : Promise.reject(new Error('Release information is unavailable.')))
      .then(payload=>{
        const latest=payload.data
        const version: VersionData = latest
          ? { tag: latest.tag, published: latest.available === true && typeof latest.tag==='string' && TAG_RE.test(latest.tag) && latest.tag===`v${latest.version}+${latest.versionCode}`, version: latest.version, versionCode: latest.versionCode, date: latest.publishedAt, changelog: latest.releaseNotes }
          : { published: false }
        if(active)setRelease(version)
      })
      .catch(()=>{if(active){setRelease(null);setLoadError('We could not load the download information. Please try again.')}})
      .finally(()=>{clearTimeout(timeout);if(active)setLoading(false)})
    return()=>{active=false;clearTimeout(timeout);controller.abort()}
  },[loadAttempt])

  const releaseReady = !loading && !loadError && release?.published === true && Boolean(release.version)

  function urlFor(targetAbi:'arm64'|'arm32'){
    return `/api/omy-play/apk/${targetAbi}?tag=${encodeURIComponent(release?.tag ?? '')}`
  }

  async function copyLink(){
    try {
      await navigator.clipboard.writeText(DOWNLOAD_PAGE)
      setShareStatus('Official download link copied.')
    } catch {
      setShareStatus('Copy the official link shown below.')
    }
  }

  function download(requestedAbi?:'arm64'|'arm32'){
    setError('')
    if(!releaseReady){setError('A published release must be available before downloading.');return}
    if(!isAndroid){setError('Open this page on a supported Android phone to download Omy Play.');return}
    const targetAbi=requestedAbi??(abi==='arm64'||abi==='arm32'?abi:null)
    if(!targetAbi){setError('Choose the Android build that matches your device.');return}
    setStatus('started')
    window.location.assign(urlFor(targetAbi))
  }

  return <div className="min-h-screen flex flex-col otya-ambient" style={{color:'var(--cosmos-text-primary)'}}>
    <SiteNav />
    <main className="flex-1 pb-24 md:pb-0">
      <section className="otya-shell py-11 sm:py-16 grid lg:grid-cols-[1fr_.72fr] gap-9 lg:gap-16 items-center">
        <div>
          <div className="flex items-center gap-4 mb-7"><Image src="https://assets.otya.site/brand/otya/v4/icons/omy-play.webp" alt="Omy Play app icon" width={64} height={64} className="rounded-[18px]" priority/><div><div className="otya-kicker mb-1">Official Android download · Otya</div><h1 className="text-3xl font-extrabold tracking-[-.045em]">Omy Play</h1></div></div>
          <h2 className="text-4xl sm:text-6xl font-extrabold tracking-[-.055em] leading-[.96] max-w-2xl">Your media.<br/>Ready offline.</h2>
          <p className="mt-5 max-w-xl text-base sm:text-lg otya-muted">Download the official Omy Play for Android. Play local video and music, use nearby Transfer and protect Private media—without requiring an account just to play your files.</p>
          <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs otya-muted"><span>Official Omy Play release</span><span>Android ARM</span><span>Offline-first</span></div>
        </div>

        <aside className="modern-card p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4"><div><div className="otya-kicker">Latest release</div><div className="font-extrabold text-xl mt-1" role="status">{loading?'Checking…':release?.published===true&&release?.version?`Omy Play ${release.version}`:'Omy Play for Android'}</div>{release?.published===true&&release?.date&&<div className="text-xs mt-1 otya-muted">Released {release.date}</div>}</div>{release?.published===true&&release?.version&&<span className="rounded-full border px-2.5 py-1 text-[10px] font-extrabold" style={{borderColor:'var(--cosmos-divider)',color:'var(--cosmos-primary)'}}>LATEST</span>}</div>
          {loadError&&<div role="alert" className="mt-4 text-sm leading-6"><p>{loadError}</p><button type="button" onClick={()=>setLoadAttempt(value=>value+1)} className="mt-2 min-h-11 underline font-bold">Try again</button></div>}
          {!loading&&!loadError&&(!release?.version||release.published===false)&&<p role="status" className="mt-4 text-sm leading-6">No public Android release is available yet. Keep your existing installation and local backups. Contact Otya support for help with recovery.</p>}
          {release?.published===true&&release?.changelog&&<details className="mt-5 border-t pt-4" style={{borderColor:'var(--cosmos-divider)'}}><summary className="cursor-pointer text-xs font-extrabold">What changed</summary><p className="text-sm leading-7 otya-muted whitespace-pre-line mt-2">{release.changelog}</p></details>}
          {releaseReady && <div className="mt-5 border-t pt-5" style={{borderColor:'var(--cosmos-divider)'}}>
            {!deviceChecked?<div className="rounded-2xl border p-4 text-center" style={{borderColor:'var(--cosmos-divider)'}}><div className="font-bold text-sm">Checking this device…</div></div>:isAndroid?<>{abi==='unknown'?<div className="space-y-3"><div className="rounded-2xl border p-4" style={{borderColor:'var(--cosmos-divider)'}}><div className="font-bold text-sm">Choose your Android build</div><p className="text-xs mt-1.5 otya-muted">Your browser did not safely report the device architecture, so Omy Play will not guess.</p></div><button type="button" disabled={!releaseReady} onClick={()=>void download('arm64')} className="cosmos-button w-full rounded-full px-5 py-3.5 text-sm font-extrabold disabled:opacity-60">Download ARM64 · most modern phones</button><button type="button" disabled={!releaseReady} onClick={()=>void download('arm32')} className="otya-quiet-button w-full rounded-full px-5 py-3.5 text-sm font-extrabold disabled:opacity-60">Download ARM32 · older 32-bit devices</button></div>:<><button type="button" disabled={!releaseReady} onClick={()=>void download()} className="cosmos-button w-full rounded-full px-5 py-3.5 text-sm font-extrabold disabled:opacity-60">{status==='started'?'Download again':`Download Omy Play${release?.version?` · v${release.version}`:''}`}</button><p className="text-[11px] mt-3 text-center otya-muted">Detected {abi==='arm64'?'ARM64':'ARM32'} Android build.</p></>}{error&&<p className="text-xs mt-3 text-center" style={{color:'var(--cosmos-error)'}}>{error}</p>}</>:<div className="rounded-2xl border p-4 text-center" style={{borderColor:'var(--cosmos-divider)'}}><div className="font-bold text-sm">Android download</div><p className="text-xs mt-1.5 otya-muted">Open this page on a supported Android phone to download Omy Play.</p></div>}
          </div>}
          {releaseReady&&status==='started'&&<p role="status" className="mt-3 text-xs leading-6 otya-muted">Download requested. Check your browser downloads before trying again.</p>}
          <div className="mt-5 border-t pt-5" style={{borderColor:'var(--cosmos-divider)'}}>
            <h3 className="text-sm font-extrabold">Share the official page</h3>
            <p className="mt-1 text-xs leading-6 otya-muted">Send this page, not an APK attachment. When a release is available, recipients can choose their Android build here.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={()=>void copyLink()} className="otya-quiet-button rounded-full px-4 py-2.5 text-sm font-bold">Copy link</button>
              <a href={`mailto:?subject=${encodeURIComponent('Omy Play — official Android download')}&body=${encodeURIComponent('Check Omy Play’s official Android release availability at '+DOWNLOAD_PAGE+'\n\nWhen a release is available, open the page on Android and follow the installation instructions.')}`} className="otya-quiet-button rounded-full px-4 py-2.5 text-sm font-bold">Share by email</a>
            </div>
            {shareStatus&&<p role="status" className="mt-2 text-sm otya-muted break-all">{shareStatus} <Link href={DOWNLOAD_PAGE} className="underline">{DOWNLOAD_PAGE}</Link></p>}
          </div>
        </aside>
      </section>

      <section className="otya-shell pb-8"><h2 className="text-xl font-extrabold">Install safely</h2><ol className="mt-3 list-decimal pl-5 space-y-2 text-sm leading-6 otya-muted"><li>Download only from this official Otya page.</li><li>Open the completed APK on Android. If prompted, allow installation from the browser or file manager you used.</li><li>Keep Play Protect enabled. Do not install if Android reports a suspicious or invalid package. Turn off the installation permission afterward.</li><li>For updates, use the same official page and install over your existing app. Do not uninstall merely to bypass a signing error.</li></ol></section>
      <section className="otya-shell pb-12"><div className="border-t pt-5 flex flex-wrap gap-5 text-sm font-bold" style={{borderColor:'var(--cosmos-divider)'}}><Link href="/omy-play">About Omy Play</Link><Link href="/help">Help</Link><Link href="/privacy">Privacy</Link></div></section>
    </main>
    <SiteFooter />
  </div>
}
