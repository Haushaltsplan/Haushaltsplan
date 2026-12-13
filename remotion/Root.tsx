import { Composition } from 'remotion'
import { DUEL_FPS, DUEL_HEIGHT, DUEL_WIDTH, type DuelVideoPlan } from '../lib/youtube/duel/duel-types'
import { EARNINGS_FPS, EARNINGS_HEIGHT, EARNINGS_WIDTH, type EarningsVideoPlan } from '../lib/youtube/earnings/earnings-types'
import { HIGHEND_FPS, HIGHEND_HEIGHT, HIGHEND_WIDTH, type VideoPlan } from '../lib/youtube/longform-v2/types'
import { StockDuel } from './duel/StockDuel'
import { DEFAULT_DUEL_PLAN } from './duel/demo-duel-plan'
import { computeDuelTimeline } from './duel/duel-timeline'
import { QuarterlyEarnings } from './earnings/QuarterlyEarnings'
import { DEFAULT_EARNINGS_PLAN } from './earnings/demo-earnings-plan'
import { computeEarningsTimeline } from './earnings/earnings-timeline'
import { AktienAnalyse } from './longform/AktienAnalyse'
import { AktienAnalyse as AktienAnalyseStudio } from './longform/AktienAnalyseLegacy'
import { berechneLongTimeline } from './longform/long-timeline'
import { AKTIEN_ANALYSE_DEFAULT_PROPS, LONG_FPS, LONG_HEIGHT, LONG_WIDTH, type AktienAnalyseProps } from './longform/long-types'
import { DEFAULT_VIDEO_PLAN } from './longform/v2/demo-plan'
import { computeHighEndTimeline } from './longform/v2/timeline-v2'

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="AktienAnalyse"
      component={AktienAnalyse}
      fps={HIGHEND_FPS}
      width={HIGHEND_WIDTH}
      height={HIGHEND_HEIGHT}
      durationInFrames={computeHighEndTimeline(DEFAULT_VIDEO_PLAN).durationInFrames}
      defaultProps={DEFAULT_VIDEO_PLAN}
      calculateMetadata={({ props }: { props: VideoPlan }) => ({
        durationInFrames: computeHighEndTimeline(props).durationInFrames,
      })}
    />
    <Composition
      id="AktienAnalyseStudio"
      component={AktienAnalyseStudio}
      fps={LONG_FPS}
      width={LONG_WIDTH}
      height={LONG_HEIGHT}
      durationInFrames={berechneLongTimeline(AKTIEN_ANALYSE_DEFAULT_PROPS).durationInFrames}
      defaultProps={AKTIEN_ANALYSE_DEFAULT_PROPS}
      calculateMetadata={({ props }: { props: AktienAnalyseProps }) => ({
        durationInFrames: berechneLongTimeline(props).durationInFrames,
      })}
    />
    <Composition
      id="QuarterlyEarnings"
      component={QuarterlyEarnings}
      fps={EARNINGS_FPS}
      width={EARNINGS_WIDTH}
      height={EARNINGS_HEIGHT}
      durationInFrames={computeEarningsTimeline(DEFAULT_EARNINGS_PLAN).durationInFrames}
      defaultProps={DEFAULT_EARNINGS_PLAN}
      calculateMetadata={({ props }: { props: EarningsVideoPlan }) => ({
        durationInFrames: computeEarningsTimeline(props).durationInFrames,
      })}
    />
    <Composition
      id="StockDuel"
      component={StockDuel}
      fps={DUEL_FPS}
      width={DUEL_WIDTH}
      height={DUEL_HEIGHT}
      durationInFrames={computeDuelTimeline(DEFAULT_DUEL_PLAN).durationInFrames}
      defaultProps={DEFAULT_DUEL_PLAN}
      calculateMetadata={({ props }: { props: DuelVideoPlan }) => ({
        durationInFrames: computeDuelTimeline(props).durationInFrames,
      })}
    />
  </>
)
