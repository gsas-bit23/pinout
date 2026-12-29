import { initI18n } from './i18n.ts'
import { HERO_CIRCUITS, mountCircuitStage } from './motion/circuit.ts'
import { initMotion } from './motion/reveal.ts'

initI18n()
initMotion()

const heroStage = document.querySelector<HTMLElement>('[data-circuit-stage]')
if (heroStage) mountCircuitStage(heroStage, HERO_CIRCUITS)
