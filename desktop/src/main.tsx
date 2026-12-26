import { pathToFileURL } from 'node:url'
import { collectGarbageWhenIdle, render } from '@gpuix/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { useLogin } from '@/hooks/mutations/auth/use-login'
import { useCurrentUser } from '@/hooks/queries/auth/use-current-user'
import { queryClient } from '@/infra/lib/query-client'
import { loginCopy } from '@/routes/-login.copy'
import { runBench } from './bench'
import { connectTo } from './connection'
import { Library } from './library'
import { color, column, radius, row } from './theme'

function Field({
  label,
  value,
  onChange,
  onSubmit,
}: {
  label: string
  value: string
  onChange: (next: string) => void
  onSubmit: () => void
}) {
  return (
    <div style={{ ...column, gap: 6 }}>
      <text style={{ color: color.muted, fontSize: 13 }}>{label}</text>
      <div
        style={{
          ...row,
          height: 36,
          paddingLeft: 10,
          paddingRight: 10,
          borderWidth: 1,
          borderColor: color.line,
          borderRadius: radius.md,
        }}
      >
        <input
          testId={label}
          value={value}
          onChange={(event) => onChange(event.value ?? '')}
          onSubmit={onSubmit}
          style={{ flexGrow: 1, height: 20, fontSize: 14, color: color.ink }}
        />
      </div>
    </div>
  )
}

function Login() {
  const login = useLogin()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const submit = () => login.mutate({ username, password })
  return (
    <div
      style={{
        ...column,
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div style={{ ...column, width: 320, gap: 16 }}>
        <text style={{ color: color.ink, fontSize: 20, fontWeight: 600 }}>
          {loginCopy.login.title}
        </text>
        <Field
          label={loginCopy.fields.username}
          value={username}
          onChange={setUsername}
          onSubmit={submit}
        />
        {/* O GPUIX 0.11 não tem campo de senha (issue #80): ela aparece. */}
        <Field
          label={loginCopy.fields.password}
          value={password}
          onChange={setPassword}
          onSubmit={submit}
        />
        <div
          testId="log-in"
          role="button"
          onClick={submit}
          style={{
            ...row,
            height: 36,
            justifyContent: 'center',
            borderRadius: radius.md,
            backgroundColor: color.ink,
            cursor: 'pointer',
          }}
        >
          <text style={{ color: color.surface, fontSize: 14 }}>
            {loginCopy.login.submit}
          </text>
        </div>
        {login.isError && (
          <text style={{ color: color.muted, fontSize: 13 }}>
            {login.error.message}
          </text>
        )}
      </div>
    </div>
  )
}

function App() {
  const user = useCurrentUser()
  return (
    <div
      style={{
        ...column,
        width: '100%',
        height: '100%',
        backgroundColor: color.surface,
      }}
    >
      {user.data ? (
        <Library username={user.data.username} />
      ) : user.isPending ? null : (
        <Login />
      )}
    </div>
  )
}

/**
 * O servidor sobe NESTE processo, como `electron/main.ts` faz — é o que torna a
 * comparação justa: o Electron também carrega o Node e o SQLite na própria conta.
 */
async function serverOrigin(): Promise<string> {
  const remote = process.env.WATCHPILE_URL
  if (remote) {
    return remote.replace(/\/$/, '')
  }
  const entry = process.env.WATCHPILE_SERVER_ENTRY
  if (!entry) {
    throw new Error('Set WATCHPILE_URL or WATCHPILE_SERVER_ENTRY')
  }
  process.env.PORT ??= '0'
  const { startServer } = await import(pathToFileURL(entry).href)
  const { port } = await startServer()
  return `http://localhost:${port}`
}

connectTo(await serverOrigin(), process.env.WATCHPILE_COOKIE ?? null)
collectGarbageWhenIdle()

render(
  <QueryClientProvider client={queryClient}>
    <App />
  </QueryClientProvider>,
  { title: 'Watchpile', appName: 'Watchpile', width: 1280, height: 800 },
)

if (process.env.BENCH) {
  runBench()
}
