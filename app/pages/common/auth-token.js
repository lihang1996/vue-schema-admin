// 登录凭证的存取，请求时会自动带上
const TOKEN_KEY = 'elpis_token'

// 读取，没有就返回空
export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || window.__ELPIS_AUTH_TOKEN__ || ''
  } catch {
    return ''
  }
}

// 保存，传空就是清除
export function setAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token)
      window.__ELPIS_AUTH_TOKEN__ = token
    } else {
      localStorage.removeItem(TOKEN_KEY)
      window.__ELPIS_AUTH_TOKEN__ = ''
    }
  } catch {
    // 隐私模式下可能存不了，忽略
  }
}

// 退出登录时清除
export function clearAuthToken() {
  setAuthToken('')
}
