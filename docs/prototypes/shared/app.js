;(() => {
  const $ = (s) => document.querySelector(s),
    root = $('[data-vsa-root]'),
    app = $('#app'),
    dlg = $('dialog'),
    kind = root.dataset.kind,
    B = kind === 'b',
    C = kind === 'c'
  const esc = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const money = (n) => '¥' + n.toFixed(2),
    areas = ['华东区', '华南区'],
    roles = ['管理员', '商品运营', '仓库主管', '只读访客'],
    nav = ['工作台', '商品管理', '库存巡检'],
    tabs = ['全部商品', '低库存', '已停用', '草稿']
  const data = [seed(0), seed(1)]
  let sheet = 0,
    area = 0,
    role = 0,
    page = 1,
    tab = 0,
    dark = false,
    green = false,
    dense = B,
    collapsed = false,
    table = !C,
    showFilters = false,
    search = '',
    cat = '',
    status = '',
    limit = 15,
    order = '',
    rev = false,
    selected = new Set(),
    focusId = '',
    mode = '正常',
    busy = false,
    edit = null,
    toast,
    trigger,
    crm = false
  const all = () => data[area],
    get = (id) => all().find((x) => x.id === id),
    low = (p) => p.stock < limit && p.state === '已启用',
    count = (i) => all().filter((p) => matches(p, i)).length
  function matches(p, i) {
    return !i || [false, low(p), p.state === '已停用', p.state === '草稿'][i]
  }
  function rows() {
    let list = all().filter(
      (p) =>
        matches(p, tab) &&
        (!cat || p.cat === cat) &&
        (!status || p.state === status) &&
        (p.id + p.name).toLowerCase().includes(search.toLowerCase()),
    )
    if (order) list.sort((a, b) => (a[order] - b[order]) * (rev ? -1 : 1))
    return list
  }
  function btn(action, label, ic = '', cls = '', title = '') {
    return (
      '<button type="button" class="' +
      cls +
      '" data-act="' +
      action +
      '" ' +
      (title ? 'title="' + title + '" aria-label="' + title + '"' : '') +
      '>' +
      (ic ? icon(ic) : '') +
      label +
      '</button>'
    )
  }
  const tool = (a, i, t) => btn(a, '', i, 'tool', t),
    options = (list, v) =>
      list
        .map(
          (x, i) => '<option value="' + i + '" ' + (i === v ? 'selected' : '') + '>' + x + '</option>',
        )
        .join('')
  const brand =
    '<div class="brand"><svg viewBox="0 0 32 32" width="31" height="31" fill="currentColor"><path d="M2 9 16 1l14 8-14 8zM2 14l14 8 14-8v6l-14 8-14-8z"/></svg><b>序川零售</b></div>'
  const badge = (p) =>
    '<span class="badge ' + (p.state === '已启用' ? 'ok' : '') + '">' + p.state + '</span>'
  const flag = (p) =>
    p.stock === 0
      ? '<span class="danger">已售罄</span>'
      : p.stock < limit
        ? '<span class="warn">低库存</span>'
        : '<span class="muted">正常</span>'
  const product = (p) =>
    pic(p) + '<span class="product" title="' + esc(p.name) + '">' + esc(p.name) + '</span>'
  function notify(s) {
    clearTimeout(toast)
    $('#msg').textContent = s
    toast = setTimeout(() => ($('#msg').textContent = ''), 2600)
  }
  function go(i) {
    sheet = 0
    page = i
    tab = i === 2 ? 1 : 0
    cat = status = search = focusId = order = ''
    mode = '正常'
    selected.clear()
    showFilters = false
    render()
  }
  function render() {
    root.dataset.dark = dark
    root.dataset.green = green
    root.dataset.dense = dense
    root.dataset.mini = collapsed
    if (crm) {
      app.innerHTML =
        '<div class="crm"><header><b>云际 CRM</b>　客户中心　 /　客户档案 <span class="grow"></span>' +
        btn('crm', '返回零售', 'back') +
        '</header><article><h2>客户管理</h2><p>销售一组 · 仅显示授权字段</p><div class="panel"><table><thead><tr><th>客户编号</th><th>客户名称</th><th>联系电话</th><th>负责人</th></tr></thead><tbody>' +
        ['澄海商贸', '华辰电子', '南桥科技', '青松零售']
          .map(
            (x, i) =>
              '<tr><td>' +
              ['00123', '123', 'C-201', 'C-202'][i] +
              '</td><td>' +
              x +
              '</td><td>138 **** 02' +
              (35 + i) +
              '</td><td>' +
              ['林夏', '周然'][i % 2] +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table></div></article></div>'
      return
    }
    if (page === -1) {
      app.innerHTML =
        '<div class="login"><section>' +
        brand +
        '<h1>登录工作台</h1><p>选择演示身份与工作区，无需密码。</p><label>演示身份<select id="role">' +
        options(roles, role) +
        '</select></label><label>工作区<select id="area">' +
        options(areas, area) +
        '</select></label>' +
        btn('enter', '进入工作台', 'next', 'primary') +
        '<a href="../index.html">返回方案对比</a></section></div>'
      return
    }
    const links = nav
      .map((n, i) =>
        btn(
          'nav:' + i,
          '<span>' + n + '</span>',
          ['grid', 'box', 'stock'][i],
          page === i ? 'active' : '',
          n,
        ),
      )
      .join('')
    const menu =
      '<nav>' +
      brand +
      '<small>运营管理</small>' +
      links +
      '<div class="grow"></div><a href="../index.html">' +
      icon('swap') +
      '<span>对比方案</span></a></nav>'
    const header =
      '<header>' +
      (!B
        ? tool('collapse', 'panel', '切换导航') +
          '<span class="crumb">运营管理　 /　 <b>' +
          nav[page] +
          '</b></span>'
        : brand + '<div class="topnav">' + links + '</div>') +
      '<span class="grow"></span><label class="area">' +
      icon('shop') +
      '<select aria-label="工作区" id="area">' +
      options(areas, area) +
      '</select></label>' +
      tool('night', dark ? 'sun' : 'moon', '切换明暗') +
      btn('settings', '<span>体验设置</span>', 'gear', 'settings', '体验设置') +
      btn('user', '<strong>林</strong><span>林夏</span>', '', 'user', '切换身份') +
      '</header>'
    const title = page === 0 ? '工作台' : page === 2 ? '库存巡检' : C ? '商品工作台' : '商品管理'
    app.innerHTML =
      '<div class="frame">' +
      (!B ? menu : '') +
      '<main>' +
      header +
      '<div class="mobileNav">' +
      links +
      '</div><article><div class="headline"><h1>' +
      title +
      '</h1><span class="muted">' +
      (page === 2 ? '仅启用商品 · 低于 ' + limit + ' 件' : page ? '共 ' + all().length + ' 款' : '') +
      '</span><span class="grow"></span>' +
      (C && page
        ? btn('view', table ? '队列视图' : '表格视图', table ? 'panel' : 'rows', 'outline')
        : '') +
      (page === 1 && role < 2 ? btn('new', '新增商品', 'add', 'primary') : '') +
      '</div>' +
      (page ? catalog() : home()) +
      '</article></main></div>'
  }
  function home() {
    return (
      '<div class="metrics">' +
      ['商品总数', '低库存商品', '待发布草稿']
        .map((x, i) =>
          btn(
            'metric:' + [0, 1, 3][i],
            '<span>' + x + '</span><b>' + count([0, 1, 3][i]) + '</b>' + icon('next'),
          ),
        )
        .join('') +
      '</div><section class="panel"><h2>需要补货</h2>' +
      all()
        .filter(low)
        .slice(0, 6)
        .map((p) =>
          btn(
            'detail:' + p.id,
            product(p) + '<span class="grow"></span>' + flag(p) + '　' + p.stock + ' 件 ' + icon('next'),
            '',
            'line',
          ),
        )
        .join('') +
      '</section>'
    )
  }
  function filters() {
    return (
      '<form class="filters"><label class="search">' +
      icon('search') +
      '<input aria-label="搜索商品" name="q" placeholder="搜索商品名称或编号" value="' +
      esc(search) +
      '"></label>' +
      [
        ['cat', '全部分类', categories, cat],
        ['state', '全部状态', ['已启用', '已停用', '草稿'], status],
      ]
        .map(
          ([id, t, list, v]) =>
            '<label class="field">' +
            (B ? t.slice(2) : '') +
            '<select aria-label="' +
            t +
            '" name="' +
            id +
            '"><option value="">' +
            t +
            '</option>' +
            list.map((x) => '<option ' + (x === v ? 'selected' : '') + '>' + x + '</option>').join('') +
            '</select></label>',
        )
        .join('') +
      '<button class="outline apply">查询</button>' +
      btn('reset', '重置', '', 'muted') +
      '</form>'
    )
  }
  function catalog() {
    const list = rows()
    const views =
      page === 2
        ? '<div class="tabs">' +
          [10, 15, 20]
            .map((x) => btn('limit:' + x, '低于 ' + x + ' 件', '', limit === x ? 'chosen' : ''))
            .join('') +
          '</div>'
        : '<div class="tabs">' +
          tabs
            .map((t, i) =>
              btn('tab:' + i, t + ' <small>' + count(i) + '</small>', '', tab === i ? 'chosen' : ''),
            )
            .join('') +
          '</div>'
    const tools =
      '<div class="tools">' +
      (B ? '<b>查询结果 · ' + list.length + '</b>' : '') +
      btn('filter', '筛选', 'filter', 'filterBtn') +
      tool('refresh', 'refresh', '刷新列表') +
      tool('dense', 'rows', '切换表格密度') +
      tool('export', 'download', '导出筛选结果') +
      '</div>'
    const bar = '<div class="bar">' + views + tools + '</div>'
    const empty =
      mode === '无权限'
        ? '暂无访问权限'
        : mode === '加载中'
          ? '正在读取商品…'
          : mode === '读取失败'
            ? '读取失败，请检查网络'
            : mode === '空数据'
              ? '尚未添加商品'
              : !list.length
                ? '没有匹配的商品'
                : ''
    let body = empty
      ? '<div class="empty">' +
        icon(empty.includes('失败') ? 'warn' : 'box') +
        '<h2>' +
        empty +
        '</h2>' +
        btn('reset', mode === '读取失败' ? '重新读取' : '恢复列表', '', 'outline') +
        '</div>'
      : table
        ? grid(list)
        : queue(list)
    return (
      '<div class="catalog ' +
      (showFilters ? 'expanded' : '') +
      '">' +
      (B
        ? '<aside><h3>' +
          icon('filter') +
          ' 筛选条件</h3>' +
          views +
          filters() +
          '<p>按 / 快速搜索</p></aside>'
        : '') +
      '<section class="panel">' +
      (B ? '<div class="bar">' + tools + '</div>' : bar + filters()) +
      body +
      '</section></div>'
    )
  }
  function grid(items) {
    const pages = Math.ceil(items.length / 50)
    sheet = Math.min(sheet, pages - 1)
    const list = items.slice(sheet * 50, sheet * 50 + 50)

    const price = role !== 2
    const sort = (label, id) => btn('sort:' + id, label + (order === id ? (rev ? ' ↓' : ' ↑') : ' ↕'))
    return (
      (selected.size
        ? '<div class="batch">已选 ' +
          selected.size +
          ' 项 ' +
          (role < 2 ? btn('enable', '批量启用', '', 'link') : '只读') +
          btn('clear', '取消选择') +
          '</div>'
        : '') +
      '<div class="scroll" tabindex="0" aria-label="商品列表"><table><thead><tr><th><input aria-label="全选" type="checkbox" id="checkAll" ' +
      (list.every((p) => selected.has(p.id)) ? 'checked' : '') +
      '></th><th>商品名称</th><th>商品编号</th><th>分类</th>' +
      (price ? '<th class="num">' + sort('售价', 'price') + '</th>' : '') +
      '<th class="num">' +
      sort('库存', 'stock') +
      '</th><th>库存状态</th><th>上架状态</th><th>负责人</th><th>更新时间</th><th>版本</th><th>操作</th></tr></thead><tbody>' +
      list
        .map(
          (p) =>
            '<tr class="' +
            (selected.has(p.id) ? 'selected' : '') +
            '"><td><input type="checkbox" aria-label="选择 ' +
            p.id +
            '" data-id="' +
            p.id +
            '" ' +
            (selected.has(p.id) ? 'checked' : '') +
            '></td><td>' +
            btn('detail:' + p.id, product(p), '', 'prod') +
            '</td><td class="code">' +
            p.id +
            '</td><td>' +
            p.cat +
            '</td>' +
            (price
              ? '<td class="num">' +
                (B && role < 2
                  ? btn('quick:' + p.id, money(p.price), '', 'quick', '快速改价 ' + p.id)
                  : money(p.price)) +
                '</td>'
              : '') +
            '<td class="num"><b>' +
            p.stock +
            '</b></td><td>' +
            flag(p) +
            '</td><td>' +
            badge(p) +
            '</td><td>' +
            p.owner +
            '</td><td class="muted">' +
            p.date +
            '</td><td>v' +
            p.version +
            '</td><td>' +
            actions(p) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div><footer>共 ' +
      items.length +
      ' 条<span class="grow"></span>每页 50 条 ' +
      (sheet ? tool('prev', 'back', '上一页') : '') +
      (sheet + 1) +
      ' / ' +
      pages +
      ' 页' +
      (sheet + 1 < pages ? tool('next', 'next', '下一页') : '') +
      '</footer>'
    )
  }
  function actions(p) {
    return (
      btn('detail:' + p.id, '详情', '', 'link') +
      (role === 3
        ? ''
        : role === 2 || page === 2
          ? role === 1
            ? ''
            : btn('stock:' + p.id, '调整库存', '', 'link')
          : btn('edit:' + p.id, '编辑', '', 'link')) +
      btn('more:' + p.id, '', 'more', 'tool', '更多操作')
    )
  }
  function queue(list) {
    const p = list.find((x) => x.id === focusId) || list[0]
    focusId = p.id
    return (
      '<div class="split"><div class="queue">' +
      list
        .map((x) =>
          btn(
            'pick:' + x.id,
            pic(x) +
              '<div><b>' +
              esc(x.name) +
              '</b><small>' +
              x.id +
              '　' +
              x.cat +
              '</small></div><div class="tail">' +
              x.stock +
              ' 件<small>' +
              flag(x) +
              '</small></div>',
            '',
            x === p ? 'picked' : '',
          ),
        )
        .join('') +
      '</div><div class="inspect">' +
      summary(p) +
      '<div class="buttons">' +
      actions(p) +
      '</div></div></div>'
    )
  }
  function summary(p) {
    return (
      '<div class="hero">' +
      pic(p) +
      '<div>' +
      badge(p) +
      '<h2>' +
      esc(p.name) +
      '</h2><span class="muted">' +
      p.id +
      '　·　' +
      p.cat +
      '</span></div></div><div class="numbers"><div>可用库存<strong>' +
      p.stock +
      ' <small>件</small></strong>' +
      flag(p) +
      '</div>' +
      (role === 2 ? '' : '<div>商品售价<strong>' + money(p.price) + '</strong>人民币</div>') +
      '<div>预警门槛<strong>' +
      limit +
      ' <small>件</small></strong>低于门槛提醒</div></div><h3>商品档案</h3><dl>' +
      Object.entries({
        所属区域: areas[area],
        负责人: p.owner,
        更新时间: p.date,
        数据版本: 'v' + p.version,
      })
        .map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>')
        .join('') +
      '</dl>'
    )
  }

  function redraw() {
    const scroll = ['.scroll', '.queue'].map((s) => [$(s)?.scrollTop || 0, $(s)?.scrollLeft || 0])
    render()
    ;['.scroll', '.queue'].forEach((s, i) => $(s)?.scrollTo(scroll[i][1], scroll[i][0]))
  }
  function modal(title, body, small = false) {
    if (!dlg.open) trigger = document.activeElement?.closest('[data-act]')?.dataset.act
    dlg.className = small ? 'small' : ''
    dlg.setAttribute('aria-label', title)
    dlg.innerHTML =
      '<header><h2>' +
      title +
      '</h2><span class="grow"></span>' +
      tool('cancel', 'close', '关闭') +
      '</header><section>' +
      body +
      '</section>'
    if (!dlg.open) dlg.showModal()
    ;(dlg.querySelector('input:not(:disabled),select') || dlg.querySelector('button')).focus()
  }
  function close(update = false) {
    edit = null
    dlg.close()
    dlg.innerHTML = ''
    if (update) redraw()
    ;(
      app.querySelector('[data-act="' + trigger + '"]') ||
      app.querySelector('.headline button,header button')
    )?.focus()
  }
  function cancel() {
    if (busy) return
    if (edit?.dirty && !confirm('放弃未保存的更改？')) return
    close()
  }
  dlg.oncancel = (e) => {
    e.preventDefault()
    cancel()
  }
  function editor(p, stock = false) {
    const draft = p || {
      name: '',
      price: 0,
      cat: categories[0],
      stock: 0,
      state: '草稿',
      version: 0,
      id: '自动生成',
    }
    edit = { p, stock, dirty: false, version: draft.version }
    const field = (label, html) => '<label>' + label + html + '</label>'
    modal(
      stock ? '调整库存' : p ? '编辑商品' : '新增商品',
      '<form id="edit" novalidate><div class="intro">' +
        (p ? pic(p) : icon('box')) +
        '<div><b>' +
        esc(p?.name || '新商品') +
        '</b><small>' +
        draft.id +
        ' · ' +
        areas[area] +
        ' · ' +
        roles[role] +
        '</small></div></div><div id="alert" role="alert"></div>' +
        (stock
          ? '<div class="numbers"><div>当前库存<strong>' +
            p.stock +
            '</strong>版本 ' +
            p.version +
            '</div><div>调整后预览<strong id="preview">' +
            p.stock +
            '</strong>单位 · 件</div></div>' +
            field(
              '库存变动量 *',
              '<input name="delta" type="number" placeholder="减少请输入负数，如 -3">',
            ) +
            field('调整原因 *', '<input name="reason" maxlength="80" placeholder="如破损、盘点修正">')
          : '<h3>基础信息</h3>' +
            field(
              '商品名称 *',
              '<input name="name" maxlength="72" placeholder="请输入商品名称" value="' +
                esc(draft.name) +
                '">',
            ) +
            field(
              '商品分类',
              '<select name="category">' +
                options(categories, categories.indexOf(draft.cat)) +
                '</select>',
            ) +
            '<h3>销售与库存</h3>' +
            field(
              '售价（元） *',
              '<input name="price" inputmode="decimal" value="' + draft.price.toFixed(2) + '">',
            ) +
            field(
              '上架状态',
              '<select name="state">' +
                options(
                  ['草稿', '已启用', '已停用'],
                  ['草稿', '已启用', '已停用'].indexOf(draft.state),
                ) +
                '</select>',
            ) +
            field('当前库存（件）', '<input disabled value="' + draft.stock + '">') +
            '<small>库存只读，请从库存巡检调整。</small>') +
        '<footer>' +
        btn('cancel', '取消', '', 'outline') +
        '<button class="primary" id="save">' +
        (stock ? '确认调整' : '保存商品') +
        '</button></footer></form>',
    )
    $('#edit').oninput = () => {
      edit.dirty = true
      if (stock) $('#preview').textContent = p.stock + Number($('#edit').elements.delta.value)
    }
  }
  function save(form) {
    if (busy) return
    const { p, stock } = edit,
      f = Object.fromEntries(new FormData(form)),
      error = $('#alert')
    form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'))
    function invalid(name, msg) {
      error.textContent = msg
      let el = form.elements.namedItem(name)
      el.setAttribute('aria-invalid', 'true')
      el.setAttribute('aria-describedby', 'alert')
      el.focus()
    }
    if (stock) {
      if (
        !Number.isSafeInteger(+f.delta) ||
        !+f.delta ||
        !Number.isSafeInteger(p.stock + Number(f.delta)) ||
        p.stock + Number(f.delta) < 0
      )
        return invalid('delta', '请填写非零整数，调整后库存不能为负数或超出范围')
      if (!f.reason.trim()) return invalid('reason', '请填写调整原因')
    } else {
      if (!f.name.trim()) return invalid('name', '请填写商品名称')
      if (!/^\d{1,8}(\.\d{1,2})?$/.test(f.price))
        return invalid('price', '售价请输入 0 到 99999999.99，最多两位小数')
    }
    if (mode === '版本冲突' && p) {
      mode = '正常'
      p.version++
      p.stock += 2
    }
    if (p && p.version !== edit.version) {
      error.innerHTML =
        '409 · 记录已更新，草稿已保留。最新版本 v' +
        p.version +
        '，库存 ' +
        p.stock +
        ' 件。请复核后再次保存。' +
        btn('rebase', '采用最新版本', '', 'outline')
      $('#save').disabled = true
      error.querySelector('button').focus()
      return
    }
    busy = true
    $('#save').disabled = true
    $('#save').textContent = '提交中…'
    setTimeout(() => {
      const record = p || {
        i: all().length,
        id: 'P-' + (Math.max(...all().map((x) => +x.id.slice(2))) + 1),
        owner: '林夏',
        stock: 0,
        version: 0,
      }
      if (stock) record.stock += Number(f.delta)
      else
        Object.assign(record, {
          name: f.name.trim(),
          price: +f.price,
          cat: categories[f.category],
          state: ['草稿', '已启用', '已停用'][f.state],
        })
      record.date = '刚刚'
      record.version++
      if (!p) {
        all().unshift(record)
        sheet = 0
        order = ''
        selected.clear()
        tab = 0
        cat = search = status = ''
      }
      focusId = record.id
      busy = false
      const receipt = record.id + ' · 已保存 · 库存 ' + record.stock + ' 件 · v' + record.version
      if (mode === '结果未知') {
        mode = '正常'
        edit = null
        modal(
          '等待核实',
          '<p>模拟响应中断，请按原操作核实，勿重复提交。</p>' +
            btn('verify:' + record.id, '核实结果', '', 'primary'),
          true,
        )
        return
      }
      close(true)
      notify(receipt)
    }, 480)
  }
  function detail(p) {
    modal(
      '商品详情',
      summary(p) +
        '<footer>' +
        btn('cancel', '关闭', '', 'outline') +
        (role === 3
          ? '只读访客无法修改'
          : (role !== 1 ? btn('stock:' + p.id, '调整库存', '', 'outline') : '') +
            (role < 2 ? btn('edit:' + p.id, '编辑商品', 'edit', 'primary') : '')) +
        '</footer>',
    )
  }
  function settings() {
    modal(
      '体验设置',
      [
        [
          'mode',
          '模拟业务状态',
          ['正常', '加载中', '空数据', '读取失败', '无权限', '版本冲突', '结果未知'],
          mode,
        ],
        ['scheme', '外观', ['浅色', '深色'], dark ? '深色' : '浅色'],
        ['brand', '品牌', ['默认品牌', '青绿品牌'], green ? '青绿品牌' : '默认品牌'],
        ['density', '行密度', ['默认', '紧凑'], dense ? '紧凑' : '默认'],
      ]
        .map(
          ([id, t, values, v]) =>
            '<label>' +
            t +
            '<select id="' +
            id +
            '">' +
            options(values, values.indexOf(v)) +
            '</select></label>',
        )
        .join('') +
        '<p>冲突和结果未知在下一次编辑保存时触发。所有变动仅在本页生效，刷新即重置。</p><div class="buttons">' +
        btn('crm', 'CRM 嵌入预览', '', 'outline') +
        btn('apply', '应用设置', '', 'primary') +
        '</div><a href="../index.html">返回三案对比</a>',
      true,
    )
  }
  function switchRole(i) {
    role = i
    close()
    go(1)
    notify('已切换为' + roles[i])
  }
  function act(s) {
    if (busy) return
    const [k, id] = s.split(':'),
      p = get(id)
    switch (k) {
      case 'nav':
        return go(+id)
      case 'enter':
        return go(0)
      case 'collapse':
        collapsed = !collapsed
        break
      case 'metric':
        go(+id === 1 ? 2 : 1)
        tab = +id
        break
      case 'view':
        table = !table
        break
      case 'filter':
        showFilters = !showFilters
        break
      case 'dense':
        dense = !dense
        return redraw()
      case 'night':
        dark = !dark
        return redraw()
      case 'settings':
        return settings()
      case 'apply':
        mode = $('#mode').selectedOptions[0].text
        green = !!+$('#brand').value
        dark = !!+$('#scheme').value
        dense = !!+$('#density').value
        close()
        if (!page) page = 1
        selected.clear()
        if (['版本冲突', '结果未知'].includes(mode)) notify('下次保存模拟' + mode)
        break
      case 'crm':
        crm = !crm
        close()
        break
      case 'user':
        return modal(
          '当前身份 · ' + roles[role],
          roles
            .map((r, i) =>
              btn(
                'role:' + i,
                r +
                  '<span class="grow"></span><small>' +
                  ['全部演示权限', '维护商品，不可调整库存', '可调整库存，隐藏售价', '仅可查看'][i] +
                  '</small>',
                i === role ? 'check' : '',
                'line',
              ),
            )
            .join('') + btn('logout', '退出到登录页', 'exit', 'line'),
          true,
        )
      case 'logout':
        close()
        return go(-1)
      case 'role':
        return switchRole(+id)
      case 'prev':
        sheet--
        selected.clear()
        break
      case 'next':
        sheet++
        selected.clear()
        break
      case 'tab':
        sheet = 0
        showFilters = false
        tab = +id
        selected.clear()
        break
      case 'limit':
        showFilters = false
        limit = +id
        selected.clear()
        break
      case 'sort':
        sheet = 0
        selected.clear()
        rev = order === id ? !rev : false
        order = id
        break
      case 'reset':
        return go(page)
      case 'refresh':
        mode = '加载中'
        render()
        return setTimeout(() => {
          if (mode === '加载中') {
            mode = '正常'
            render()
            notify('列表已刷新')
          }
        }, 480)
      case 'clear':
        selected.clear()
        return redraw()
      case 'enable':
        if (role < 2 && confirm('确认启用所选 ' + selected.size + ' 件商品？')) {
          for (const x of all())
            if (selected.has(x.id) && x.state !== '已启用') {
              x.state = '已启用'
              x.version++
            }
          selected.clear()
          notify('批量启用完成')
        }
        break
      case 'quick': {
        if (role >= 2) return
        if (mode !== '正常') return editor(p)
        const cell = app.querySelector('[data-act="quick:' + id + '"]').parentElement
        cell.innerHTML =
          '<input class="quickEntry" aria-label="快速改价" value="' + p.price.toFixed(2) + '">'
        const input = cell.firstChild
        input.select()
        input.onblur = () => {
          cell.innerHTML = btn('quick:' + id, money(p.price), '', 'quick', '快速改价 ' + id)
        }
        input.onkeydown = (e) => {
          if (e.key === 'Escape') return input.blur()
          if (e.key !== 'Enter') return
          if (!/^\d{1,8}(\.\d{1,2})?$/.test(input.value)) return notify('请填写有效售价，最多两位小数')
          p.price = +input.value
          p.version++
          p.date = '刚刚'
          input.blur()
          notify('已更新 ' + p.id + ' 售价')
        }
        notify('回车保存，Esc 取消')
        return
      }
      case 'pick':
        focusId = id
        redraw()
        $('.inspect').scrollTop = 0
        return app.querySelector('[data-act="' + s + '"]')?.focus({ preventScroll: true })
      case 'detail':
        return detail(p)
      case 'new':
        if (role < 2) editor()
        return
      case 'edit':
        if (role < 2) editor(p)
        return
      case 'stock':
        if (role === 0 || role === 2) editor(p, true)
        return
      case 'more':
        return modal(
          '商品操作',
          '<p>' +
            esc(p.name) +
            '</p>' +
            (role < 2
              ? btn('toggle:' + id, p.state === '已启用' ? '停用商品' : '启用商品', 'swap', 'line')
              : '') +
            (role === 0 || role === 2 ? btn('stock:' + id, '调整库存', 'stock', 'line') : '') +
            (role < 2 && p.state === '草稿'
              ? btn('delete:' + id, '删除草稿', 'close', 'line danger')
              : '') +
            (role === 3 ? '只读访客无法修改商品。' : ''),
          true,
        )
      case 'toggle':
        if (role >= 2) return
        p.state = p.state === '已启用' ? '已停用' : '已启用'
        p.version++
        selected.delete(id)
        close(true)
        return notify('商品状态已更新')
      case 'delete':
        if (role < 2 && p.state === '草稿' && confirm('确认删除该草稿？')) {
          all().splice(all().indexOf(p), 1)
          selected.delete(id)
          close(true)
          notify('草稿已删除')
        }
        return
      case 'cancel':
        return cancel()
      case 'rebase':
        edit.version = edit.p.version
        $('#alert').textContent = '已采用 v' + edit.version + '，请复核并确认提交'
        if (edit.stock) {
          $('.numbers strong').textContent = edit.p.stock
          $('.numbers div').firstElementChild.nextSibling.textContent = '版本 ' + edit.version
          $('#edit').oninput()
        }
        $('#save').disabled = false
        return $('#save').focus()
      case 'verify':
        close(true)
        return notify('已核实 · ' + id + ' 库存 ' + p.stock + ' 件 · v' + p.version)
      case 'export': {
        if (['无权限', '读取失败', '空数据', '加载中'].includes(mode)) return notify('当前状态不可导出')
        const a = document.createElement('a')
        a.download = '商品清单.json'
        a.href = URL.createObjectURL(
          new Blob(
            [JSON.stringify(rows(), (k, v) => (role === 2 && k === 'price' ? undefined : v), 2)],
            { type: 'application/json' },
          ),
        )
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 800)
        return
      }
    }
    render()
  }
  root.onclick = (e) => {
    const s = e.target.closest('[data-act]')?.dataset.act
    if (s) act(s)
  }
  root.onsubmit = (e) => {
    e.preventDefault()
    if (e.target.id === 'edit') return save(e.target)
    const f = Object.fromEntries(new FormData(e.target))
    cat = f.cat
    status = f.state
    search = f.q.trim()
    sheet = 0
    selected.clear()
    showFilters = false
    render()
  }
  root.onchange = (e) => {
    const el = e.target
    if (el.id === 'role') role = +el.value
    if (el.id === 'area') {
      area = +el.value
      notify('已切换至' + areas[area])
      if (page >= 0) go(page)
    }
    if (el.id === 'checkAll' || el.dataset.id) {
      for (const p of rows().slice(sheet * 50, sheet * 50 + 50))
        if (el.id === 'checkAll' || el.dataset.id === p.id)
          el.checked ? selected.add(p.id) : selected.delete(p.id)
      redraw()
      ;(el.id === 'checkAll' ? $('#checkAll') : $('[data-id="' + el.dataset.id + '"]'))?.focus({
        preventScroll: true,
      })
    }
  }
  document.onkeydown = (e) => {
    if (e.key === '/' && !dlg.open && !e.target.matches('input,select') && $('.search input')) {
      e.preventDefault()
      if (!$('.search input').offsetWidth) {
        showFilters = true
        render()
      }
      $('.search input').focus()
    }
  }
  render()
})()
