import { describe, expect, it } from 'vitest'
import { apiProxy } from '../../build/index'

describe('vsa --api', () => {
  it('把 apiBase 路径转发到接口服务的源', () => {
    expect(apiProxy('http://127.0.0.1:7001/ignored', '/api/v1/')).toEqual({ '/api/v1/': { target: 'http://127.0.0.1:7001', changeOrigin: false } })
    expect(apiProxy('https://api.test', 'api/')).toEqual({ '/api/': { target: 'https://api.test', changeOrigin: false } })
  })

  it('地址写错、apiBase 已是完整地址或为根路径时说明原因', () => {
    expect(() => apiProxy('127.0.0.1:7001', '/api/')).toThrow('--api 必须是完整地址')
    expect(() => apiProxy('http://127.0.0.1:7001', 'https://api.test/')).toThrow('不需要 --api')
    expect(() => apiProxy('http://127.0.0.1:7001', '/')).toThrow('无法区分页面与接口请求')
  })
})
