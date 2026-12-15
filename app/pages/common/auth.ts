/**
 * 身份契约（technical-design §10.2、§11）：宿主提供会话来源，框架只认能力键与工作区，不认识角色名。
 * 凭证只在发送请求时由 headers() 附加，不进入配置、查询键与偏好。
 */

export interface WorkspaceInfo {
  /** 稳定标识，进入查询键与请求上下文。 */
  readonly id: string
  readonly label: string
}

export interface SessionInfo {
  readonly user: { readonly id: string; readonly name: string }
  /** 当前工作区下的能力键；'*' 表示全部。 */
  readonly abilities: readonly string[]
  /** 可切换的工作区；不提供时不显示切换入口。 */
  readonly workspaces?: readonly WorkspaceInfo[]
  /** 当前工作区 id。 */
  readonly workspace?: string | null
}

/**
 * 宿主的会话来源，作为 createAdminApp 的 session 选项传入。
 *
 * @example
 * createAdminApp({
 *   config, models, providers,
 *   session: {
 *     async load({ signal }) {
 *       const res = await fetch('/api/session', { signal })
 *       return res.status === 401 ? null : res.json()
 *     },
 *     headers: () => ({ authorization: `Bearer ${tokenStore.access}` }),
 *     refresh: () => tokenStore.refresh(),
 *     switchWorkspace: (id, { signal }) => fetch(`/api/session/workspace/${id}`, { method: 'POST', signal }).then((r) => r.json()),
 *     login: () => location.assign('/login'),
 *   },
 * })
 */
export interface SessionSource {
  /** 读取当前会话；未登录返回 null。框架在它完成前不请求任何业务数据。 */
  load(ctx: { readonly signal: AbortSignal }): Promise<SessionInfo | null>
  /** 发送请求前附加的凭证头。 */
  headers?(): Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>
  /** 续期凭证；并发的 401 只调用一次。返回 true 表示成功。 */
  refresh?(): Promise<boolean>
  /** 宿主确认新工作区资格，返回该工作区下的会话（能力可能不同）。 */
  switchWorkspace?(id: string, ctx: { readonly signal: AbortSignal }): Promise<SessionInfo>
  /** 未登录或登录过期时，“去登录”按钮调用它，通常跳转到宿主登录页。 */
  login?(): void
}

const SESSION_KEYS = ['load', 'headers', 'refresh', 'switchWorkspace', 'login'] as const

/** 校验宿主传入的会话来源：缺少 load 或键名写错时启动即报错并指明键名。 */
export function assertSessionSource(source: unknown): asserts source is SessionSource {
  if (typeof source !== 'object' || source === null) throw new TypeError('[vsa] session 必须是对象，至少包含 load 方法')
  for (const key of Object.keys(source)) {
    if (!(SESSION_KEYS as readonly string[]).includes(key)) throw new TypeError(`[vsa] session 不支持键 "${key}"，只允许 ${SESSION_KEYS.join('、')}`)
    if (typeof (source as Record<string, unknown>)[key] !== 'function') throw new TypeError(`[vsa] session.${key} 必须是函数`)
  }
  if (typeof (source as { load?: unknown }).load !== 'function') throw new TypeError('[vsa] session 缺少 load 方法：返回当前会话，未登录时返回 null')
}

/** 校验 load / switchWorkspace 的返回值，格式不对时给出明确错误而不是静默当作无权限。 */
export function assertSessionInfo(value: unknown, from: string): asserts value is SessionInfo {
  const fail = (reason: string) => new TypeError(`[vsa] session.${from} 返回的会话格式不正确：${reason}`)
  if (typeof value !== 'object' || value === null) throw fail('应为对象或 null')
  const v = value as Record<string, unknown>
  const user = v['user'] as Record<string, unknown> | undefined
  if (typeof user !== 'object' || user === null || typeof user['id'] !== 'string' || typeof user['name'] !== 'string') throw fail('缺少 user.id 或 user.name')
  if (!Array.isArray(v['abilities']) || !v['abilities'].every((a) => typeof a === 'string')) throw fail('abilities 应为字符串数组')
  const workspaces = v['workspaces']
  if (workspaces !== undefined && (!Array.isArray(workspaces) || !workspaces.every((w: unknown) => typeof w === 'object' && w !== null && typeof (w as Record<string, unknown>)['id'] === 'string' && typeof (w as Record<string, unknown>)['label'] === 'string'))) {
    throw fail('workspaces 应为 { id, label } 数组')
  }
  const workspace = v['workspace']
  if (workspace !== undefined && workspace !== null && typeof workspace !== 'string') throw fail('workspace 应为工作区 id 或 null')
}
