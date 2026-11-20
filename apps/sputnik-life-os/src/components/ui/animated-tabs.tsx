import { useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import './animated-tabs.css'

export type AnimatedTab = {
  id: string
  label: string
  content: ReactNode
}

type Props = {
  tabs: AnimatedTab[]
  defaultTab?: string
  className?: string
  layoutGroup?: string
  onAddTab?: () => void
  trailing?: ReactNode
}

export function AnimatedTabs({
  tabs,
  defaultTab,
  className = '',
  layoutGroup = 'active-tab',
  onAddTab,
  trailing,
}: Props) {
  const [activeTab, setActiveTab] = useState(defaultTab || tabs[0]?.id)

  if (!tabs.length) return null

  const active = tabs.find((t) => t.id === activeTab) ?? tabs[0]

  return (
    <div className={`anim-tabs ${className}`.trim()}>
      <div className="anim-tabs__bar">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`anim-tabs__btn${tab.id === active.id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.id === active.id ? (
              <motion.span
                layoutId={layoutGroup}
                className="anim-tabs__pill"
                transition={{ type: 'spring', duration: 0.55, bounce: 0.18 }}
              />
            ) : null}
            <span className="anim-tabs__label">{tab.label}</span>
          </button>
        ))}
        {onAddTab ? (
          <button type="button" className="anim-tabs__add" onClick={onAddTab} aria-label="Add tab">
            +
          </button>
        ) : null}
        {trailing}
      </div>

      <div className="anim-tabs__panel">
        <AnimatePresence mode="wait">
          <motion.div
            key={active.id}
            className="anim-tabs__content"
            initial={{ opacity: 0, scale: 0.96, x: -8, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, x: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96, x: -8, filter: 'blur(8px)' }}
            transition={{ type: 'spring', duration: 0.45, bounce: 0.12 }}
          >
            {active.content}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
