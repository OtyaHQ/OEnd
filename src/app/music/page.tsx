import { permanentRedirect } from 'next/navigation'

// Retain only product retirement and recovery information, not promotion.
export default function RetiredMusicRoute() {
  permanentRedirect('/omy-play/')
}
