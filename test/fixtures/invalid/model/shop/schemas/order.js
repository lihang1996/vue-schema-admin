// 故意写错：searchOption 拼错
module.exports = {
    api: '/api/proj/order',
    schema: { type: 'object', properties: { status: { type: 'string', label: '订单状态', searchOptoin: { comType: 'input' } } } },
}
