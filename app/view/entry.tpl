<!DOCTYPE html>
<html lang="zh-CN" class="{{theme}}">
<head>
<title>{{name}}</title>
<link href="/static/normalize.css" rel="stylesheet">
<link href="/static/logo.png" rel="icon" type="image/x-icon">
 </head>
<body style="margin:0">
 <!-- 页面挂在这里 -->
 <div id="root"></div>
 <!-- 后端传给前端的数据，下面的脚本会取出来放到 window 上 -->
 <input id="projKey" value="{{ projKey}}"style = "display:none;" />
<input id="env" value="{{env}}" style = "display:none;" />
<input id="options" value="{{options}}" style = "display:none;" />
</body>

<script type="text/javascript">
 try{
   window.projKey = document.getElementById('projKey').value
    window.env = document.getElementById('env').value
    const options = document.getElementById('options').value
    window.options = JSON.parse(options)
 } catch(e){
    console.log(e)
 }

</script>
</html>