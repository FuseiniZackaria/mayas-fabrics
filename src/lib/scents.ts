import type { Product } from './types.ts'

/** Bottles we made studio pictures for ourselves */
export type House = 'quescent' | 'ikeda' | 'eyfel' | 'tesla' | 'pump' | 'splash'

/** Fragrances that have 3D artwork: product address, scent name, wall colour, and what the bottle looks like. */
export interface Scent {
  slug: string; key: string; name: string; hex: string
  kind: 'loris' | 'tresbien' | 'spray' | House
  /** Perfume bottles come with a black or a clear cap. "box" means we only have photos of the box. */
  cap?: 'black' | 'clear' | 'box'
  /** Colour of the liquid. 'clear' leaves the bottle see-through. */
  liquid?: string
}
const s = (key: string, name: string, hex: string): Scent => ({ slug: `loris-${key}`, key, name, hex, kind: 'loris' })
const t = (key: string, name: string, hex: string, cap: Scent['cap'], liquid?: string): Scent => ({ slug: `tres-bien-${key}`, key, name, hex, kind: 'tresbien', cap, liquid })
const m = (key: string, name: string, hex: string, liquid: string): Scent => ({ slug: `loris-spray-${key}`, key, name, hex, kind: 'spray', liquid })
const h = (kind: House, key: string, slug: string, name: string, hex: string, liquid: string): Scent => ({ slug, key, name, hex, kind, liquid })
export const diffusers: Scent[] = [
  s('cherry', 'Cherry', '#b52f51'),
  s('lavender', 'Lavender', '#7b63b1'),
  s('lemon', 'Lemon', '#e4bb31'),
  s('strawberry', 'Strawberry', '#cb423e'),
  s('rose', 'Rose', '#d4788d'),
  s('pineapple', 'Pineapple', '#eba52b'),
  s('bubble-gum', 'Bubble Gum', '#da68a2'),
  s('raspberry-vanilla', 'Raspberry & Vanilla', '#9b355b'),
  s('shangri-la', 'Shangri-La', '#446ebe'),
  s('black-ice', 'Black Ice', '#4f7c93'),
  s('cologne', 'Cologne', '#835b39'),
]
export const perfumes: Scent[] = [
  t('asad', 'Asad', '#c08f31', 'black', '#8f771c'),
  t('sauvage', 'Sauvage', '#486279', 'black', '#828e9a'),
  t('yara', 'Yara', '#e899b6', 'clear', '#8f6c29'),
  t('good-girl', 'Good Girl', '#8d8894', 'clear', '#89451b'),
  t('baccarat', 'Baccarat', '#79465d', 'box'),
  t('aventus', 'Aventus', '#75675a', 'black', '#958d74'),
  t('jadore', 'Jadore', '#d1a76b', 'clear', '#a89267'),
  t('bad-boy', 'Bad Boy', '#364875', 'black', '#828e9a'),
  t('la-vie-est-belle', 'La Vie Est Belle', '#ac87c3', 'clear', '#772f1c'),
  t('bleu-de', 'Bleu De', '#3a4eb1', 'black', '#7e8ead'),
  t('flora', 'Flora Gorgeous Gardenia', '#df879d', 'clear', '#ac888f'),
  t('ombre-nomade', 'Ombre Nomade', '#ad6341', 'black', '#a38569'),
  t('donna', 'Donna Born in Roma Intense', '#ce6482', 'clear', '#964617'),
  t('club-de-nuit', 'Club de Nuit Intense', '#63523e', 'black', '#968a64'),
  t('si', 'Si', '#cab77f', 'clear', '#8c3f14'),
  t('stronger-with-you', 'Stronger With You', '#8d5232', 'black', '#998250'),
  t('collection-no358', 'Collection No.358', '#cb3536', 'clear', '#a87d64'),
  t('k-parfum', 'K Parfum', '#624d8d', 'black', '#8f8391'),
]
export const sprays: Scent[] = [
  m('angel', 'Angel', '#709ac0', '#3a709e'),
  m('aqua', 'Aqua', '#5eb8ca', '#3196ad'),
  m('babylon-gardens', "Babylon Garden's", '#709455', '#447136'),
  m('citrus-lavender', 'Citrus & Lavender', '#7e4b9a', '#6d324d'),
  m('exotic-blend', 'Exotic Blend', '#3d9ec4', '#1a81ac'),
  m('lavender-musk', 'Lavender & Musk', '#8b6cb7', '#6a468e'),
  m('melon', 'Melon', '#db9550', '#b67318'),
  m('ocean-breeze', 'Ocean Breeze', '#3f7dc7', '#1859ab'),
  m('powder', 'Powder', '#d37c68', '#b13924'),
  m('rose', 'Rose', '#d27097', '#b24673'),
  m('sanawbar-pine', 'Sanawbar (Pine)', '#70a459', '#5a8d3d'),
  m('sandalwood', 'Sandalwood', '#b36739', '#a64d15'),
  m('sea-sparkle', 'Sea Sparkle', '#32479d', '#1a2d8c'),
  m('secret-garden', 'Secret Garden', '#95386f', '#731a5f'),
  m('tango-in-mango', 'Tango In Mango', '#d8962d', '#b37918'),
  m('white-musk', 'White Musk', '#8e877f', 'clear'),
]
export const house: Record<House, Scent[]> = {
  quescent: [
    h('quescent', 'lemon', 'quescent-lemon-diffuser', 'Lemon', '#a9c24a', '#4fa030'),
    h('quescent', 'black-ice', 'quescent-black-ice-diffuser', 'Black Ice', '#6fa3b5', '#2b7f98'),
    h('quescent', 'bubble-gum', 'quescent-bubble-gum-diffuser', 'Bubble Gum', '#c8cc58', '#b3b51e'),
    h('quescent', 'shangri-la', 'quescent-shangri-la-diffuser', 'Shangri-La', '#5b85cf', '#1746c0'),
    h('quescent', 'cherry', 'quescent-cherry-diffuser', 'Cherry', '#d4574f', '#d3231a'),
    h('quescent', 'rose', 'quescent-rose-diffuser', 'Rose', '#e39a9d', '#e2431f'),
    h('quescent', 'cologne', 'quescent-cologne-diffuser', 'Cologne', '#b98a5c', '#dc8f14'),
    h('quescent', 'strawberry', 'quescent-strawberry-diffuser', 'Strawberry', '#e8785a', '#e54c14'),
  ],
  ikeda: [
    h('ikeda', 'berries', 'ikeda-berries-diffuser', 'Berries', '#8d7bb0', '#f0eef2'),
    h('ikeda', 'peach', 'ikeda-peach-diffuser', 'Peach', '#f0a58c', '#f5eeea'),
    h('ikeda', 'vanilla', 'ikeda-vanilla-diffuser', 'Vanilla', '#e6cd97', '#f3efe2'),
    h('ikeda', 'pineapple', 'ikeda-pineapple-diffuser', 'Pineapple', '#c9b83f', '#f2f0dc'),
    h('ikeda', 'cherry', 'ikeda-cherry-diffuser', 'Cherry', '#9c4a55', '#f2ecec'),
  ],
  eyfel: [
    h('eyfel', 'pineapple', 'eyfel-pineapple-diffuser', 'Pineapple', '#e2b45a', '#dfe08a'),
    h('eyfel', 'raspberry', 'eyfel-raspberry-diffuser', 'Raspberry', '#d36a7d', '#d8354f'),
    h('eyfel', 'mango', 'eyfel-mango-diffuser', 'Mango', '#eb9a5a', '#efa277'),
  ],
  tesla: [
    h('tesla', '3', 'tesla-3-diffuser', 'No. 3', '#7d8fa6', '#e8e0c8'),
    h('tesla', '4', 'tesla-4-diffuser', 'No. 4', '#8d9b7c', '#e8e0c8'),
    h('tesla', '5', 'tesla-5-diffuser', 'No. 5', '#a98a72', '#e8e0c8'),
    h('tesla', '6', 'tesla-6-diffuser', 'No. 6', '#8a7f9c', '#e8e0c8'),
    h('tesla', '7', 'tesla-7-diffuser', 'No. 7', '#6f9596', '#e8e0c8'),
    h('tesla', '8', 'tesla-8-diffuser', 'No. 8', '#a67a7c', '#e8e0c8'),
  ],
  pump: [
    h('pump', 'ocean', 'eyfel-spray-ocean', 'Ocean', '#6fb0d3', '#8fd0ee'),
    h('pump', 'lemon', 'eyfel-spray-lemon', 'Lemon', '#e3cf4f', '#ece32a'),
    h('pump', 'cherry', 'eyfel-spray-cherry', 'Cherry', '#c9544f', '#d9281e'),
    h('pump', 'bubble-gum', 'eyfel-spray-bubble-gum', 'Bubble Gum', '#e58a9a', '#d62f2f'),
    h('pump', 'tropical-forest', 'eyfel-spray-tropical-forest', 'Tropical Forest', '#86b878', '#a5dd70'),
    h('pump', 'blackberry', 'eyfel-spray-blackberry', 'Blackberry', '#b5688c', '#e8638c'),
    h('pump', 'vanilla', 'eyfel-spray-vanilla', 'Vanilla', '#e6a56a', '#f5a04c'),
  ],
  splash: [
    h('splash', 'amber', 'body-splash-amber', 'Amber bottle', '#d98a4a', '#e8701a'),
    h('splash', 'gold', 'body-splash-gold', 'Gold bottle', '#d9b04c', '#eeb822'),
    h('splash', 'lime', 'body-splash-lime', 'Lime bottle', '#b6c25a', '#d6e04a'),
    h('splash', 'pink', 'body-splash-pink', 'Pink bottle', '#efa9a4', '#f7b9a8'),
    h('splash', 'aqua', 'body-splash-aqua', 'Aqua bottle', '#8fc4c4', '#a6dede'),
  ],
}
export const scentOf = (p: Product) => [...diffusers, ...sprays, ...perfumes, ...Object.values(house).flat()].find((x) => x.slug === p.slug)
/** A photo of it: the bottle close up, or the box and bottle together */
export const scentPhoto = (x: Scent, close: boolean) => (x.kind in house ? `/images/range/${x.kind}-${x.key}-${close ? 'podium' : 'hero'}.webp` : x.kind === 'loris' ? `/images/scents/${x.key}-${close ? 'close' : 'box'}.webp` : `/images/${x.kind === 'spray' ? 'sprays' : 'perfume'}/${x.key}-${close ? 'podium' : 'hero'}.webp`)
