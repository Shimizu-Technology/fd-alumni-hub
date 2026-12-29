import { useState } from 'react'
import { Band, Chips, Empty, Loading, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { PhotoWall } from '../../components/public/PhotoWall'
import { SelectField } from '../../components/public/SelectField'
import { VideoCards } from '../../components/public/Videos'
import { api } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { isHomeTagged, isRealPhoto, photoCredit, photoNote } from '../../lib/photos'
import type { MediaAsset } from '../../lib/types'
import { safeHttpsHref, safePublicImageHref } from '../../lib/urls'
import { photoCaption } from './HistoryDetailPage'

type Kind = 'photo' | 'video' | 'flyer'

export function GalleryPage() {
  const [kind, setKind] = useState<Kind>('photo')
  const [year, setYear] = useState('')
  const { data, loading, error, reload } = useAsync(() => api.publicMedia({ archive: true, limit: 200 }), [])
  const assets = data?.mediaAssets || []
  const years = [...new Set(assets.flatMap((asset) => assetYear(asset) ?? []))].sort((a, b) => b - a)
  const inYear = assets.filter((asset) => !year || assetYear(asset) === Number(year))
  const photos = onePerPicture(inYear.filter(isRealPhoto)).sort((a, b) => Number(isHomeTagged(b)) - Number(isHomeTagged(a)))
  const videos = inYear.filter((asset) => asset.mediaType === 'video')
  const flyers = onePerPicture(inYear.filter((asset) => (asset.mediaType || 'photo') === 'photo' && !isRealPhoto(asset) && isShowable(asset)))
  const hasFlyers = assets.some((asset) => (asset.mediaType || 'photo') === 'photo' && !isRealPhoto(asset) && isShowable(asset))
  const shown = kind === 'flyer' ? flyers : photos
  const noun = { photo: 'photos', video: 'videos', flyer: 'flyers' }[kind]

  return (
    <>
      <PageTop title="Photos and videos" lead="Tap a photo to see it full size." />
      <Band tone="night" className="page-body">
        {error && data && <StaleNote onRetry={reload}>The gallery couldn’t refresh. This is the last copy.</StaleNote>}
        {error && !data ? <Trouble title="The gallery didn’t load" onRetry={reload} />
          : loading && !data ? <Loading label="Loading photos" />
          : !assets.length ? <Empty title="No photos yet">Photos and videos show up here as they’re added.</Empty>
          : (
            <>
              <div className="fd-fields">
                <Chips<Kind> label="Show" value={kind} onChange={setKind} options={[{ value: 'photo', label: 'Photos' }, { value: 'video', label: 'Videos' }, ...(hasFlyers ? [{ value: 'flyer' as const, label: 'Flyers' }] : [])]} />
                {years.length > 1 && <SelectField label="Year" value={year} onChange={setYear} all="Every year" options={years.map((value) => ({ value: String(value), label: String(value) }))} />}
              </div>
              {kind === 'video'
                ? (videos.length ? <VideoCards key={year} videos={videos} step={9} /> : <Empty title={`No videos${year ? ` from ${year}` : ''} yet`} />)
                : (shown.length
                  ? <PhotoWall key={`${kind}${year}`} label={kind} step={17} lead={kind === 'photo' && shown.length > 4} photos={shown.map((asset) => ({ url: asset.imageUrl!, caption: caption(asset), credit: photoCredit(asset), href: safeHttpsHref(asset.articleUrl) }))} />
                  : <Empty title={`No ${noun}${year ? ` from ${year}` : ''} yet`} />)}
            </>
          )}
      </Band>
    </>
  )
}

function assetYear(asset: MediaAsset) {
  const year = photoNote(asset.imageUrl)?.year ?? (asset.takenAt ? new Date(asset.takenAt).getFullYear() : Number(/\b(19[89]\d|20\d\d)\b/.exec(asset.title)?.[1]))
  return Number.isFinite(year) ? year : null
}

function caption(asset: MediaAsset) {
  const year = assetYear(asset)
  const text = photoCaption(asset)
  return year && !text.includes(String(year)) ? `${text}, ${year}` : text
}

function onePerPicture(assets: MediaAsset[]) {
  return [...new Map(assets.map((asset) => [asset.imageUrl, asset])).values()]
}

function isShowable(asset: MediaAsset) {
  return Boolean(safePublicImageHref(asset.imageUrl)) && !photoNote(asset.imageUrl)?.dead && !/image unavailable/i.test(asset.title)
}
