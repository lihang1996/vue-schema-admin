// 服务端专用配置只写在环境文件里：config.default.ts 会被浏览器入口一起打包。
export default {
  server: { port: 0 },
  token: 'Bearer e4',
}
