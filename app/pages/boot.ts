/**
 * 实例生命周期（technical-design §5.4）：创建 → 编译 → 等待身份 → 解析当前页 → 首次读取 → 销毁。
 *
 * 注册表记录页面上的实例：同一元素重复挂载被拒绝；独占地址路径的实例只能有一个，
 * 其余实例必须用 urlKey 进入嵌入模式。销毁只释放实例自有的资源。
 */

const elements = new WeakMap<Element, string>()
const urlKeys = new Map<string, string>()
let pathOwner: string | null = null

/** 当前页面上占用地址路径的实例；测试与排查用。 */
export function routingOwners(): { path: string | null; keys: readonly string[] } {
  return { path: pathOwner, keys: [...urlKeys.keys()] }
}

/**
 * 登记路由方式。不传 urlKey 时独占地址路径，同页只能有一个这样的实例。
 * 返回释放函数。
 */
export function claimRouting(appId: string, urlKey: string | null): () => void {
  if (urlKey === null) {
    if (pathOwner !== null && pathOwner !== appId) {
      throw new Error(`[vsa] 页面上已有实例 ${pathOwner} 占用地址路径。同页放多个后台时，给每个实例传不同的 urlKey，例如 createAdminApp({ ..., urlKey: 'orders' })`)
    }
    pathOwner = appId
    return () => {
      if (pathOwner === appId) pathOwner = null
    }
  }
  if (!/^[a-z][a-z0-9-]*$/.test(urlKey)) throw new Error(`[vsa] urlKey "${urlKey}" 只能包含小写字母、数字与连字符，并以字母开头`)
  const owner = urlKeys.get(urlKey)
  if (owner !== undefined && owner !== appId) throw new Error(`[vsa] urlKey "${urlKey}" 已被实例 ${owner} 使用，同页每个实例的 urlKey 必须不同`)
  urlKeys.set(urlKey, appId)
  return () => {
    if (urlKeys.get(urlKey) === appId) urlKeys.delete(urlKey)
  }
}

/** 登记挂载点：一个元素只能挂一个实例。返回释放函数。 */
export function claimElement(el: Element, appId: string): () => void {
  const owner = elements.get(el)
  if (owner !== undefined) {
    throw new Error(owner === appId ? `[vsa] 实例 ${appId} 已经挂载，不能重复挂载` : `[vsa] 该元素上已挂载实例 ${owner}，先调用它的 dispose() 再挂载新实例`)
  }
  elements.set(el, appId)
  return () => {
    if (elements.get(el) === appId) elements.delete(el)
  }
}

/** 按登记顺序的逆序执行清理；单个清理失败不阻止其余清理。 */
export class Disposer {
  private readonly tasks: (() => void)[] = []
  private done = false

  add(task: () => void): void {
    if (this.done) task()
    else this.tasks.push(task)
  }

  get disposed(): boolean {
    return this.done
  }

  run(): void {
    if (this.done) return
    this.done = true
    for (const task of this.tasks.splice(0).reverse()) {
      try {
        task()
      } catch (error) {
        console.error('[vsa] 释放资源时出错', error)
      }
    }
  }
}
