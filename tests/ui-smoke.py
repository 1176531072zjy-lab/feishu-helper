# Optional local browser integration: python with Playwright + Chromium, npm run dev -- equivalent Vite command.
# All tables, identities, invoices and writes are synthetic; no Feishu calls.
from playwright.sync_api import sync_playwright
import os, sys, zipfile, hashlib
from pathlib import Path
from xml.etree import ElementTree as ET
base=os.environ.get('V46_URL','http://127.0.0.1:8896')
mock="""
const tid=localStorage.fakeReal?'formal-synthetic':'synthetic-personal-table';
const row=(id,g,s,a,n,reporter='提报甲',store='店铺甲')=>({recordId:id,fields:{g,s,a,n,size:'60×90',shape:'长方形',reporter,store,date:'2026/12/18'}});
const data=window.data=[row('old','D','已完成',[{id:'me'}],1),row('old2','B','已完成',[{id:'me'}],3),row('mine1','A','已完成',[{id:'me'}],0),row('mine2','','已完成',[{id:'me'}],2),row('unknown','A','',[],1),row('other','A','已完成',[{id:'other'}],0),row('r1','B','待领取',[],2),row('r2','C','待领取',[],3),row('r3','D','待领取',[],1),row('r4','D','待领取',[],1)];
const fields=id=>data.find(x=>x.recordId===id).fields;
window.writes=[];window.reads=0;window.located=[];window.failScan=false;
const t={getName:async()=>localStorage.fakeReal?'外包需求表':'测试-需求提报',getMeta:async()=>({id:tid}),getFieldMetaList:async()=>Object.entries({g:'难易度（小怪）',s:'状态（7天内交付）',a:'外包画师',n:'需求张数',size:'产品尺寸',shape:'版型要求',reporter:'提报人员',store:'店铺',date:'提报日期'}).map(([id,name])=>({id,name,type:id==='a'?11:3})),
getRecordsByPage:async()=>{reads++;if(failScan)throw Error('network');return {hasMore:false,records:structuredClone(data),total:data.length}},
getCellString:async(k,id)=>fields(id)[k],getCellValue:async(k,id)=>fields(id)[k],
onRecordModify:cb=>{window.fire=cb},getViewById:async()=>({getMeta:async()=>({type:1,property:{groupInfo:[{fieldId:'s'}]}})}),getRecordIdListByPage:async()=>({hasMore:false,total:data.length,recordIds:data.map(x=>x.recordId)}),
setCellValue:async(k,id,v)=>{writes.push([k,id]);fields(id)[k]=v;fields(id).s='制作中';window.fire();return true}};
export async function host(){return {base:{getActiveTable:async()=>t,getSelection:async()=>({baseId:'synthetic-base',tableId:tid,viewId:'view'})},bridge:{getBaseUserId:async()=>'me'},ui:{showRecordDetailDialog:async({recordId})=>{located.push(recordId);return true}}}}
"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--disable-gpu'],chromium_sandbox=True)
 p=b.new_page(viewport={'width':320,'height':800},accept_downloads=True)
 p.set_default_timeout(12000)
 errors=[]
 p.on('pageerror',lambda e: (errors.append(str(e)),print('PAGE ERROR',e,flush=True)))
 p.route('**/holder',lambda r:r.fulfill(content_type='text/html',body='<style>body{margin:0}iframe{border:none;width:100%;height:100vh}</style><iframe src="/"></iframe>'))
 def test_writer(route):
  result=route.fetch()
  fixture_hash=hashlib.sha256(b"synthetic-personal-table").hexdigest()
  route.fulfill(response=result,body=result.text().replace("f178261f325329b29a10b1c99a81c13ccf1fe175c32b96e15ac214ea0a4d6cb5",fixture_hash))
 p.route('**/test-writer.js*',test_writer)
 p.route('**/host.js*',lambda r:r.fulfill(content_type='application/javascript',body=mock))
 p.goto(base+'/holder')
 f=p.frames[1]
 f.wait_for_function("document.querySelector('#detail')?.textContent.includes('已连接')")
 f.click('#toggle')
 f.wait_for_function("document.querySelector('#incomeBadge').textContent==='2' && !document.querySelector('#incomeReview').hidden")
 assert f.inner_text('#available')=='4'
 assert f.locator('.brand .mark').inner_text()=='◎'
 # Real clicks: single/double must be distinguished and liked is separate.
 f.locator('#queue .item').nth(1).locator('.interest-heart').dblclick()
 f.wait_for_function("document.querySelector('#likedCount').textContent==='1'")
 assert f.locator('#likedQueue .item').first.locator('.interest-heart').get_attribute('data-pref')=='liked'
 f.locator('#likedQueue .item').first.locator('.interest-heart').dblclick()
 f.wait_for_function("document.querySelector('#likedCount').textContent==='0'")
 assert f.locator('#state').is_hidden()
 assert f.evaluate("Math.abs(document.querySelector('.chevron').getBoundingClientRect().y+10-(document.querySelector('#modeTrigger').getBoundingClientRect().y+document.querySelector('#modeTrigger').getBoundingClientRect().height/2))<1")
 f.locator('#queue .item').first.locator('.interest-heart').click()
 f.wait_for_function("document.querySelector('#available').textContent==='3'")
 f.locator('#ignoredSection summary').click()
 assert f.locator('#ignoredQueue .item').count()==1
 assert f.locator('#ignoredQueue .item').first.get_by_role('button',name='定位订单',exact=False).is_disabled()
 p.reload();f=p.frames[1]
 f.wait_for_function("document.querySelector('#detail')?.textContent.includes('已连接')")
 f.click('#toggle');f.wait_for_function("document.querySelector('#available').textContent==='3'")
 f.locator('#ignoredSection').evaluate('el=>el.open=true');f.locator('#ignoredQueue .item').first.locator('.interest-heart').press('ArrowLeft')
 assert f.inner_text('#available')=='4'
 assert f.evaluate('document.documentElement.scrollWidth <= innerWidth')
 f.click('#modeTrigger')
 assert f.evaluate("Math.abs(document.querySelector('#modeMenu').getBoundingClientRect().width-document.querySelector('#modeTrigger').getBoundingClientRect().width)<1")
 f.get_by_role('button',name='辅助接单',exact=True).click()
 f.click('#incomeReview')
 assert f.locator('#incomePage').is_visible()
 assert f.locator('.issue').count()==2
 f.locator('.issue').first.get_by_role('button',name='编辑').click()
 f.locator('.issue').first.locator('select').select_option('A')
 f.locator('.issue').first.locator('input').fill('1')
 assert f.locator('.issue-edit strong').inner_text()=='¥40'
 f.get_by_role('button',name='确认并计入').click()
 f.wait_for_function("document.querySelector('#issueCount').textContent.includes('1 笔')")
 f.locator(".issue").first.get_by_role("button",name="编辑").click()
 f.locator(".issue").first.locator("select").select_option("D")
 f.get_by_role("button",name="确认并计入").click()
 f.wait_for_function("document.querySelector('#issueCount').textContent.includes('0 笔')")
 f.click('#issuesClose')
 assert f.locator("#incomeReview").is_hidden()
 assert f.inner_text('#modeLabel')=='辅助接单中'
 f.locator('#queue .item').first.get_by_role('button',name='定位订单',exact=False).click()
 f.wait_for_function('located.length===1')
 assert f.evaluate('writes.length')==0
 f.locator('#queue .item').first.get_by_role('button',name='领取').click()
 f.wait_for_function("!document.querySelector('#follow').hidden")
 f.evaluate("data.find(r=>r.recordId==='r1').fields.a=[{id:'other'}];data.find(r=>r.recordId==='r1').fields.s='制作中'")
 f.click('#confirmNative')
 f.wait_for_function("!document.querySelector('#resolve').hidden")
 f.locator('#claimHeart').press('ArrowLeft')
 assert f.locator('#claimAlertHome #resolve').is_visible()
 assert f.locator('#claimHeart').get_attribute('data-pref')=='disliked'
 f.locator('#claimHeart').press('ArrowLeft')
 assert f.locator('#claimAlertHome #resolve').is_visible()
 f.click('#resolve');f.check('#noClaim')
 f.check('input[value="其他原因"]');f.fill('#reason','合成测试异常')
 f.click('#later');f.click('#resolve')
 assert f.input_value('#reason')=='合成测试异常'
 f.click('#confirmResult');assert f.locator('#resolve').is_hidden()
 f.click('[data-tab=settings]');f.click('#openLogs')
 assert f.locator('#log button[aria-label="定位订单"]').count()==0
 assert f.locator('#log .log-order').count()>0
 assert 'B级' in f.locator('#log .log-order').first.inner_text()
 if f.locator('#log .log-expand').count():
  expand=f.locator('#log .log-expand').first
  expand.click();assert expand.get_attribute('aria-expanded')=='true';expand.click()
 f.click('[data-tab=settlement]')
 f.locator('#company summary').click()
 assert f.locator('#companyProfiles').count()==0
 assert f.locator('#vaultToggle').inner_text()=='锁定'
 assert f.evaluate("()=>{const a=document.querySelector('#vaultToggle').getBoundingClientRect(),b=document.querySelector('#forget').getBoundingClientRect();return Math.abs(a.top-b.top)<1&&Math.abs(a.height-b.height)<1&&Math.abs(a.width-b.width)<1}")
 f.fill('#buyer','合成测试公司');f.fill('#taxId','FAKE-CODE');f.fill('#name','合成测试人员')
 f.click('#vaultToggle');f.fill('#password','test-password-123');f.fill('#passwordConfirm','test-password-123');f.click('#passwordOK');f.wait_for_function("document.querySelector('#vaultToggle').textContent==='解锁'")
 f.wait_for_function("document.querySelector('#globalMessage')?.textContent.includes('已加密保存')")
 assert f.locator('#buyer').is_disabled() and f.input_value('#buyer')==''
 assert '合成测试公司' not in f.evaluate("localStorage.getItem('pgw-42-encrypted')")
 f.click('#vaultToggle');f.fill('#password','wrong-password');f.click('#passwordOK')
 f.wait_for_function("document.querySelector('#passwordError').textContent.includes('密码错误')")
 assert f.locator('#buyer').is_disabled()
 f.fill('#password','test-password-123');f.click('#passwordOK')
 f.wait_for_function("document.querySelector('#vaultToggle').textContent==='锁定'")
 assert f.input_value('#buyer')=='合成测试公司'
 f.fill('#taxId','FAKE-EDITED');f.click('#vaultToggle');f.fill('#password','test-password-123');f.click('#passwordOK')
 f.wait_for_function("document.querySelector('#vaultToggle').textContent==='解锁'")
 f.click('#vaultToggle');f.fill('#password','test-password-123');f.click('#passwordOK')
 f.wait_for_function("document.querySelector('#vaultToggle').textContent==='锁定'")
 assert f.input_value('#taxId')=='FAKE-EDITED'
 # Verify history unlock without importing any invoice in a storage-isolated wide child.
 f.click('#vaultToggle');f.fill('#password','test-password-123');f.click('#passwordOK')
 f.wait_for_function("document.querySelector('#vaultToggle').textContent==='解锁'")
 with p.expect_popup() as encrypted_popup:f.click('#exportWide')
 child=encrypted_popup.value;child.wait_for_selector('#sheet[open]')
 child.evaluate("()=>{const get=Storage.prototype.getItem;Object.defineProperty(Storage.prototype,'getItem',{value:function(k){if(k==='pgw-42-encrypted')return null;return get.call(this,k)},configurable:true})}")
 assert child.evaluate("localStorage.getItem('pgw-42-encrypted')") is None
 child.click('#next')
 if child.locator('#confirmDialog').is_visible():child.click('#confirmOK')
 child.wait_for_function("!document.querySelector('#step1').hidden")
 child.get_by_role('button',name='解锁并自动填充').click()
 child.fill('#password','test-password-123');child.click('#passwordOK')
 child.wait_for_function("document.querySelector('#b_buyer').value==='合成测试公司'")
 child.close()
 f.click('#forget');f.click('#confirmOK')
 f.wait_for_function("localStorage.getItem('pgw-42-encrypted')===null")
 assert f.input_value('#buyer')==''
 assert f.locator('#vaultToggle').inner_text()=='锁定'

 f.click('[data-tab=settlement]')
 with p.expect_popup() as pop:
  f.click('#exportWide')
 wide=pop.value
 wide.wait_for_selector('body.settlement-window #sheet[open]',timeout=12000)
 assert wide.locator('main').is_hidden()
 assert wide.locator('#steps').inner_text().replace("\n","").find('核对导出')>=0
 wide.close()
 f.evaluate('window.open=()=>null');f.click('#export')
 f.wait_for_function("document.querySelector('#sheet').open")
 f.get_by_role('button',name='＋ 添加明细').click()
 f.fill('#groupReporter','合成甲');f.fill('#groupStore','店铺乙');f.select_option('#groupGrade','B+');f.fill('#groupQty','2')
 assert f.inner_text('#groupAmount')=='¥70.00'
 f.locator('#groupForm button[type=submit]').click()
 assert '合成甲-店铺乙-B+' in f.inner_text('#groupRows')
 f.click('#next')
 if f.locator('#confirmDialog').is_visible():f.click('#confirmOK')
 f.wait_for_function("!document.querySelector('#step1').hidden")
 f.fill('#invoiceText','发票号码：12345678901234567890\n开票日期：2026年12月28日\n价税合计：￥1.00')
 f.get_by_role('button',name='识别并填入').click()
 assert f.input_value('#b_ticket')=='1.00'
 f.click('#next');f.wait_for_function("!document.querySelector('#step2').hidden")
 f.click('#download');f.wait_for_function("!document.querySelector('#step1').hidden")
 assert f.locator('#b_buyer').get_attribute('aria-invalid')=='true'
 for key,value in {'buyer':'合成公司','taxId':'FAKE','name':'合成人员','identity':'FAKE-ID','personalBank':'FAKE-BANK','mobile':'FAKE-PHONE','vat':'0','rate':'免征'}.items():f.fill('#b_'+key,value)
 f.click('#next');f.click('#download');f.wait_for_function("!document.querySelector('#step1').hidden")
 assert f.locator('#b_ticket').get_attribute('aria-invalid')=='true'
 # Use exact computed gross; invoice file itself is not a prerequisite.
 total=f.locator('#groupTotal').text_content().split('¥')[-1]
 f.fill('#b_ticket',total)
 f.click('#next')
 f.wait_for_function("!document.querySelector('#step2').hidden")
 assert '合成甲-店铺乙-B+' in f.inner_text('#wordPreview')
 with p.expect_download() as dl:f.click('#download')
 outfile=os.path.abspath('outputs/V465-synthetic.docx');dl.value.save_as(outfile)
 with zipfile.ZipFile(outfile) as z:
  assert z.testzip() is None
  xml=z.read('word/document.xml').decode()
  assert '合成甲-店铺乙-B+' in xml
 f.click('#close');f.click('[data-tab=monitor]')
 assert f.inner_text('#modeLabel')=='辅助接单中'
 f.evaluate('failScan=true;fire()')
 f.wait_for_function("document.querySelector('#state').textContent==='读取异常'")
 assert f.inner_text('#modeLabel')=='辅助接单中'
 assert f.evaluate('writes.length')==0
 assert f.evaluate('document.documentElement.scrollWidth <= innerWidth')
 f.evaluate('failScan=false;fire()')
 f.wait_for_function("document.querySelector('#state').textContent!=='读取异常'",timeout=25000)
 f.click('#modeTrigger');f.get_by_role('button',name='自动接单（测试）',exact=True).click();f.click('#confirmOK')
 f.wait_for_function("document.querySelector('#daily').textContent==='3 / 3'",timeout=70000)
 assert f.evaluate('writes.length')==3
 f.click('[data-tab=settings]');f.click('#openLogs');assert '自动领取成功' in f.inner_text('#log')
 f.evaluate("localStorage.fakeReal='1'");p.reload();f=p.frames[1]
 f.wait_for_function("document.querySelector('#detail')?.textContent.includes('已连接')")
 f.click('#toggle');f.wait_for_function("document.querySelector('#available').textContent==='4'")
 f.click('#modeTrigger');assert f.get_by_role('button',name='自动接单（正式表两单测试）').is_enabled()
 f.get_by_role('button',name='辅助接单',exact=True).click()
 assert f.locator('#queue .item').first.get_by_role('button',name='领取').count()==0
 f.click('[data-tab=settings]');f.click('#openLogs');assert '自动领取成功' not in f.inner_text('#log')
 assert f.evaluate('writes.length')==0
 f.click('[data-tab=monitor]')
 f.locator('#queue .item').first.locator('.interest-heart').press('ArrowLeft')
 f.click('#modeTrigger');f.get_by_role('button',name='自动接单（正式表两单测试）',exact=True).click()
 assert f.locator('#formalTestRows input').count()==3
 assert 'r1' not in f.locator('#formalTestRows input').evaluate_all('(xs)=>xs.map(x=>x.value)')
 f.click('#formalTestCancel')
 f.locator('#ignoredSection').evaluate('el=>el.open=true');f.locator('#ignoredQueue .item').first.locator('.interest-heart').press('ArrowLeft')
 f.click('#modeTrigger');f.get_by_role('button',name='自动接单（正式表两单测试）',exact=True).click()
 f.locator('#formalTestRows input').nth(1).check();f.locator('#formalTestRows input').nth(3).check()
 selected=f.locator('#formalTestRows input:checked').evaluate_all('(xs)=>xs.map(x=>x.value)')
 f.click('#formalTestOK')
 f.wait_for_function("document.querySelector('#daily').textContent==='2 / 2' && document.querySelector('#modeLabel').textContent==='监测中'",timeout=70000)
 assert f.evaluate('writes.length')==2
 assert set(f.evaluate('writes.map(x=>x[1])'))==set(selected), (selected,f.evaluate('writes'))
 f.evaluate('fire()');f.wait_for_timeout(1200);assert f.evaluate('writes.length')==2
 p.reload();f=p.frames[1]
 f.wait_for_function("document.querySelector('#detail')?.textContent.includes('已连接')")
 f.click('#toggle');f.wait_for_function("document.querySelector('#available').textContent==='4'")
 f.click('#modeTrigger');assert f.get_by_role('button',name='自动接单（正式表两单测试）').is_disabled()
 f.click('[data-tab=settings]');assert f.locator('.settings-group[open]').count()==0
 assert f.locator('nav [data-tab]').count()==3
 assert f.locator('nav [data-tab=logs]').count()==0
 before=f.locator('#openLogs').evaluate("el=>getComputedStyle(el).borderBottomColor")
 f.locator('#openLogs').hover()
 assert f.locator('#openLogs').evaluate("el=>getComputedStyle(el).borderBottomColor")==before
 f.click('#openLogs')
 assert f.locator('#logsPage').is_visible()
 assert f.locator('nav [data-tab=settings]').get_attribute('aria-current')=='page'
 f.click('#logsBack');assert f.locator('#settingsPage').is_visible()
 f.click('#avatarRow')
 f.locator('#avatarFile').set_input_files({'name':'test.png','mimeType':'image/png','buffer':__import__('base64').b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/e0AAAAASUVORK5CYII=')})
 f.wait_for_function("document.querySelector('#avatarPreview img')?.complete")
 assert f.inner_text('#globalMessage').endswith('头像已更换')
 assert f.locator('#avatarChoose').is_enabled()
 p.reload();f=p.frames[1]
 f.wait_for_function("document.querySelector('.brand .mark img')?.complete")
 f.click('[data-tab=settings]');f.click('#avatarRow')
 assert f.locator('#avatarPreview img').count()==1
 f.click('#avatarReset')
 f.wait_for_function("!document.querySelector('#avatarPreview img')");assert f.inner_text('#globalMessage').endswith('已恢复默认头像')
 assert f.locator('#avatarPreview img').count()==0

 assert f.evaluate('document.documentElement.scrollWidth <= innerWidth')
 assert not errors,errors
 print('PASS: avatar reload, top Message, double-click grouping, password modal, isolated wide encrypted snapshot & independent unlock, final required-field validation, 320px, mode menu, false anomaly exclusion, two income reviews, independent locate/claim, failure reason draft, settlement popup, invoice mismatch, Word export, monitoring retry, auto cap, formal selected two-write cap and reload persistence, scoped logs, settings collapse, opt-out/recovery, pending review preserved, scope and refresh, centered chevron, hidden duplicate status, log text and order detail, expandable long logs, encrypt/lock, wrong password, unlock/edit/relock, confirmed local deletion.')
 b.close()
