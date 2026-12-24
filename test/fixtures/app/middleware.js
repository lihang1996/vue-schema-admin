module.exports = (app) => {
    app.use(app.middlewares.apiSignVerify)
}
