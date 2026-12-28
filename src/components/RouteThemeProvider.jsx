import { ThemeProvider } from 'next-themes'
import { useLocation } from 'react-router-dom'
import { forcedThemeFor } from '@/lib/forcedTheme'

/** Sits inside the router so staff paths can force the light Daylight theme (src/lib/forcedTheme.js). */
export default function RouteThemeProvider({ children }) {
  const { pathname } = useLocation()
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} storageKey="hakum-theme" disableTransitionOnChange forcedTheme={forcedThemeFor(pathname)}>
      {children}
    </ThemeProvider>
  )
}
