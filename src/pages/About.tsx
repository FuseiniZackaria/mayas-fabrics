import { Link } from 'react-router-dom'
import WalkThrough from '../components/WalkThrough'
import { useShop } from '../lib/shop'
import { useTitle } from '../lib/util'

/** The shop's story and the walk through the shop, moved here from the old "Visit us" page. */
export default function About() {
  useTitle('About us')
  const { settings: s } = useShop()
  return (
    <>
      <div className="wrap grid items-end gap-6 pt-10 pb-10 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
        <div>
          <p className="mb-3 text-xs font-bold tracking-[.18em] text-orange uppercase">About us</p>
          <h1 className="text-5xl leading-tight">Walk through the shop</h1>
        </div>
        <div>
          <p className="text-lg leading-relaxed whitespace-pre-line">{s.story}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/shop" className="btn-main">Shop all products</Link>
            <Link to="/contact" className="btn-line">Find the shop</Link>
          </div>
        </div>
      </div>
      <WalkThrough />
    </>
  )
}
