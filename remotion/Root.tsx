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
import { MoatShort } from './MoatShort'
import { berechneMoatShortTimeline } from './moat-short-timeline'
import { StockRace } from './StockRace'
import { berechneStockRaceTimeline } from './stock-race-timeline'
import { STOCK_RACE_DEFAULT_PROPS, STOCK_RACE_FPS, STOCK_RACE_HEIGHT, STOCK_RACE_WIDTH, type StockRaceProps } from './stock-race-types'
import {
  MOAT_SHORT_DEFAULT_PROPS,
  MOAT_SHORT_FPS,
  MOAT_SHORT_HEIGHT,
  MOAT_SHORT_WIDTH,
  type MoatShortProps,
} from './moat-short-types'

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="MoatShort"
      component={MoatShort}
      fps={MOAT_SHORT_FPS}
      width={MOAT_SHORT_WIDTH}
      height={MOAT_SHORT_HEIGHT}
      durationInFrames={berechneMoatShortTimeline(MOAT_SHORT_DEFAULT_PROPS).durationInFrames}
      defaultProps={MOAT_SHORT_DEFAULT_PROPS}
      calculateMetadata={({ props }: { props: MoatShortProps }) => ({
        durationInFrames: berechneMoatShortTimeline(props).durationInFrames,
      })}
    />
    <Composition
      id="StockRace"
      component={StockRace}
      fps={STOCK_RACE_FPS}
      width={STOCK_RACE_WIDTH}
      height={STOCK_RACE_HEIGHT}
      durationInFrames={berechneStockRaceTimeline(STOCK_RACE_DEFAULT_PROPS).durationInFrames}
      defaultProps={STOCK_RACE_DEFAULT_PROPS}
      calculateMetadata={({ props }: { props: StockRaceProps }) => ({
        durationInFrames: berechneStockRaceTimeline(props).durationInFrames,
      })}
    />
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
