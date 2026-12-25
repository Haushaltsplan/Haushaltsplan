import { Composition } from 'remotion'
import { DUEL_FPS, DUEL_HEIGHT, DUEL_WIDTH, type DuelVideoPlan } from '../lib/youtube/duel/duel-types'
import { EARNINGS_FPS, EARNINGS_HEIGHT, EARNINGS_WIDTH, type EarningsVideoPlan } from '../lib/youtube/earnings/earnings-types'
import { HIGHEND_FPS, HIGHEND_HEIGHT, HIGHEND_WIDTH, type VideoPlan } from '../lib/youtube/longform-v2/types'
import { TOP5_FPS, TOP5_HEIGHT, TOP5_WIDTH, type Top5VideoPlan } from '../lib/youtube/top5/top5-types'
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
import { Top5BuyZone } from './top5/Top5BuyZone'
import { DEFAULT_TOP5_PLAN } from './top5/demo-top5-plan'
import { computeTop5Timeline } from './top5/top5-timeline'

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
    <Composition
      id="Top5BuyZone"
      component={Top5BuyZone}
      fps={TOP5_FPS}
      width={TOP5_WIDTH}
      height={TOP5_HEIGHT}
      durationInFrames={computeTop5Timeline(DEFAULT_TOP5_PLAN).durationInFrames}
      defaultProps={DEFAULT_TOP5_PLAN}
      calculateMetadata={({ props }: { props: Top5VideoPlan }) => ({
        durationInFrames: computeTop5Timeline(props).durationInFrames,
      })}
    />
  </>
)
