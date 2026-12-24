import axios from 'axios'
import md5 from 'md5'
import { ElMessage } from 'element-plus'
import { getAuthToken, clearAuthToken } from './auth-token.js'

// 给每次请求一个编号，方便查日志
function genRequestId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

/**
 * 统一的请求方法：自动带上签名、当前项目和登录凭证，出错时自动弹提示
 * 成功返回 { success, data, metadata }，失败会抛出错误，需要自己 catch
 */
const curl = ({
  url,
  method = 'post',
  headers = {},
  query = {},
  data = {},
  responseType = 'json',
  timeout = 60000,
  errorMessage = '网络异常',
}) => {
  // 签名，要和后端 api-sign-verify.js 用同一个密钥
  const signKey = 'njahuih2ib3i23bibhijbi1221ijbnibi4'
  const st = Date.now()
  const token = getAuthToken()

  const dtoHeaders = {
    ...headers,
    s_t: st,
    s_sign: md5(`${signKey}_${st}`),
    'x-request-id': genRequestId(),
  }

  if (token) {
    dtoHeaders.Authorization = `Bearer ${token}`
  }

  // 项目接口要告诉后端是哪个项目
  if (url.indexOf('/api/proj/') > -1 && window.projKey) {
    dtoHeaders.proj_key = window.projKey
  }

  const ajaxSetting = {
    url,
    method,
    params: query,
    data,
    responseType,
    timeout,
    headers: dtoHeaders,
  }

  return axios.request(ajaxSetting).then((response) => {
    const resData = response.data || {}
    const { success } = resData

    // 接口返回了失败，按错误码提示
    if (!success) {
      const { message, code } = resData
      if (code === 40100 || code === 40101) {
        clearAuthToken()
        ElMessage.error('登录已过期，请重新登录')
        window.location.href = '/view/login'
      } else if (code === 40300 || code === 40301) {
        ElMessage.error(message || '无权限执行该操作')
      } else if (code === 442) {
        ElMessage.error('请求参数异常')
      } else if (code === 445) {
        ElMessage.error('请求不合法')
      } else if (code === 446) {
        ElMessage.error('缺少项目必要参数')
      } else if (code === 50000) {
        ElMessage.error(message)
      } else {
        ElMessage.error(errorMessage)
      }
      return Promise.reject({ success, code, message })
    }

    const { data: resPayload, metadata } = resData
    return Promise.resolve({ data: resPayload, metadata, success })
  }).catch((error) => {
    const { response, message } = error
    // 请求本身失败，比如没登录、超时、断网
    const httpStatus = response?.status
    const bodyCode = response?.data?.code

    if (httpStatus === 401 || bodyCode === 40100 || bodyCode === 40101) {
      clearAuthToken()
      ElMessage.error('登录已过期，请重新登录')
      window.location.href = '/view/login'
      return Promise.reject(error)
    }

    if (httpStatus === 403 || bodyCode === 40300 || bodyCode === 40301) {
      ElMessage.error(response?.data?.message || '无权限执行该操作')
      return Promise.reject(error)
    }

    if (message?.match(/timeout/)) {
      return Promise.reject({ message: 'Request timeout', code: 504 })
    }
    return Promise.reject(error)
  })
}

export default curl
