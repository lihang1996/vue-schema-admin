import type { SessionInfo, SessionSource } from '@lh199.123/vue-schema-admin/pages'

/**
 * 演示用会话：华东可以看商品与供应商，华南只能看商品。
 * 真实项目在这里调用宿主的登录与授权接口。
 */
const workspaces = [
  { id: 'east', label: '华东' },
  { id: 'south', label: '华南' },
]

const abilities: Record<string, string[]> = {
  east: ['product.view', 'product.edit', 'product.remove', 'supplier.view'],
  south: ['product.view', 'product.edit'],
}

const delay = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(timer), reject(new DOMException('已取消', 'AbortError'))), { once: true })
  })

function sessionFor(workspace: string): SessionInfo {
  return { user: { id: 'u-1001', name: '演示用户' }, abilities: abilities[workspace] ?? [], workspaces, workspace }
}

export const session: SessionSource = {
  async load({ signal }) {
    await delay(300, signal)
    return sessionFor(sessionStorage.getItem('demo.workspace') ?? 'east')
  },
  async switchWorkspace(id, { signal }) {
    await delay(400, signal)
    sessionStorage.setItem('demo.workspace', id)
    return sessionFor(id)
  },
  login: () => window.location.reload(),
}
