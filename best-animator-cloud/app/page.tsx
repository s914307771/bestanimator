'use client';
import {useEffect,useMemo,useState} from 'react';
import {getSupabase} from '../lib/supabase';
import ProfitPanel from './ProfitPanel';
import type {User} from '@supabase/supabase-js';
import {LayoutDashboard,Users,CalendarDays,ClipboardList,Wallet,Banknote,Plus,PartyPopper,Trash2,Search,ArrowRight,CheckCircle2,AlertTriangle,Shirt,UsersRound,ArchiveRestore,Bell,ExternalLink,ShieldCheck,UserCog,CheckSquare} from 'lucide-react';
type Client={id:string;name:string;phone:string;source:string};
type Order={id:string;clientId:string;program:string;date:string;start:string;duration:number;price:number;status:'lead'|'pending'|'confirmed'|'done'|'cancelled';staff:string;costume:string;location:string;teamId:string|null};
type Payment={id:string;orderId:string;amount:number;date:string;kind:'payment'|'refund';note:string;createdBy:string|null;createdAt:string};
type Expense={id:string;orderId:string|null;category:'props'|'animators'|'transport'|'other'|'dima_salary';amount:number;date:string;note:string;isVoided:boolean;voidReason:string;createdBy:string|null;createdAt:string;updatedBy:string|null;updatedAt:string};
type ExpenseCategoryFilter=Expense['category']|'all';
type ExpenseSort='date_desc'|'amount_desc'|'category';
type AuditEvent={id:string;entityType:'expense'|'payment';entityId:string;action:string;actorId:string|null;occurredAt:string;before:Record<string,unknown>|null;after:Record<string,unknown>|null};
type Profile={userId:string;name:string;role:string};
type StaffPermission={userId:string;permission:string};
type PermissionEvent={id:number;userId:string;permission:string;action:string;actorId:string|null;occurredAt:string};
type Execution={orderId:string;stage:string;note:string;updatedBy:string|null;updatedAt:string};
type ExecutionEvent={id:number;orderId:string;oldStage:string|null;newStage:string;oldNote:string|null;newNote:string;actorId:string|null;occurredAt:string};
type StatusEvent={id:number;orderId:string;previousStatus:string;newStatus:string;actorId:string|null;occurredAt:string};
const accessDefinitions=[
 ['orders.create','Создавать заказы и клиентов'],
 ['orders.update_status','Изменять статус заказа'],
 ['orders.cancel','Отменять заказы'],
 ['orders.complete','Утверждать завершение заказа'],
 ['execution.update','Отмечать подготовку и исполнение'],
 ['finance.view_payments','Просматривать платежи и поступления'],
 ['finance.record_payment','Принимать и фиксировать оплату'],
 ['finance.record_refund','Оформлять возвраты клиентам'],
 ['finance.view_expenses','Видеть расходы по заказам'],
 ['finance.create_expense','Добавлять расходы'],
 ['finance.edit_expense','Редактировать расходы с историей'],
 ['finance.void_expense','Отменять ранее учтённые расходы'],
 ['audit.view','Просматривать историю финансовых операций'],
 ['catalog.manage','Редактировать персонажей и фото'],
 ['teams.manage','Управлять командами'],
 ['telegram.manage','Настраивать Telegram-получателей']
] as const;
const stageTitles:Record<string,string>={new:'Не начато',contacted:'Связались с клиентом',confirmed:'Согласовано',preparing:'Подготовка',ready:'Готово к выезду',on_site:'На площадке',performed:'Программа проведена',issue:'Проблема / требуется внимание'};

type Character={id:string;name:string;notes:string;active:boolean;category:string;imageUrl:string|null;premium:boolean;showInApp:boolean};
type CharacterDraft={name:string;notes:string;category:string;active:boolean;premium:boolean;showInApp:boolean};
const emptyCharacterDraft=():CharacterDraft=>({name:'',notes:'',category:'Аниматоры',active:true,premium:false,showInApp:false});
const characterCategories=['Аниматоры','Супергерои','Мультгерои','Сказочные герои','Принцессы','Новогодние персонажи','Клоуны и ведущие'];
const characterBucket='dbs-character-cards';
const characterImageTypes:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const characterImageLimit=8*1024*1024;
type Team={id:string;name:string;notes:string;active:boolean};
type Assignment={orderId:string;characterId:string};
type Recipient={id:string;name:string;role:'manager'|'animator';teamId:string|null;chatId:string;active:boolean};
type Store={clients:Client[];orders:Order[];payments:Payment[];expenses:Expense[];audit:AuditEvent[];profiles:Profile[];characters:Character[];teams:Team[];assignments:Assignment[];recipients:Recipient[];permissions:StaffPermission[];permissionAudit:PermissionEvent[];execution:Execution[];executionAudit:ExecutionEvent[];statusAudit:StatusEvent[]};
const seed:Store={clients:[],orders:[],payments:[],expenses:[],audit:[],profiles:[],characters:[],teams:[],assignments:[],recipients:[],permissions:[],permissionAudit:[],execution:[],executionAudit:[],statusAudit:[]};
const money=(n:number)=>new Intl.NumberFormat('ru-RU').format(n)+' сум';
// Business reporting and default operation dates are always in Uzbekistan time.
const todayUz=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const nav=[{key:'cabinet',label:'Мой кабинет',icon:ShieldCheck},{key:'dashboard',label:'Обзор',icon:LayoutDashboard},{key:'clients',label:'Клиенты',icon:Users},{key:'orders',label:'Заказы',icon:ClipboardList},{key:'execution',label:'Исполнение',icon:CheckSquare},{key:'calendar',label:'Календарь',icon:CalendarDays},{key:'payments',label:'Платежи',icon:Wallet},{key:'expenses',label:'Расходы',icon:Wallet},{key:'profit',label:'Прибыль',icon:Banknote},{key:'audit',label:'История операций',icon:ClipboardList},{key:'characters',label:'Персонажи',icon:Shirt},{key:'characterCalendar',label:'Занятость',icon:CalendarDays},{key:'teams',label:'Команды',icon:UsersRound},{key:'notifications',label:'Telegram',icon:Bell},{key:'staff',label:'Сотрудники и права',icon:UserCog}] as const;
type Tab=typeof nav[number]['key'];
const statLabel:Record<Order['status'],string>={lead:'Новая заявка',pending:'Ожидает оплаты',confirmed:'Подтверждён',done:'Выполнен',cancelled:'Отменён'};
const nextId=(prefix:string)=>`${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`;
const overlap=(a:Order,b:Order)=>a.date===b.date&&a.start<bEnd(b)&&b.start<bEnd(a);
function bEnd(o:Order){const [h,m]=o.start.split(':').map(Number);return `${String(Math.floor((h*60+m+o.duration)/60)).padStart(2,'0')}:${String((h*60+m+o.duration)%60).padStart(2,'0')}`}
export default function Home(){
 const [tab,setTab]=useState<Tab>('cabinet'); const [store,setStore]=useState<Store>(seed);
 const [user,setUser]=useState<User|null>(null);const [authLoading,setAuthLoading]=useState(true);const [busy,setBusy]=useState(false);const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [authError,setAuthError]=useState('');
 const [clientForm,setClientForm]=useState(false);const [orderForm,setOrderForm]=useState(false);const [orderClientMode,setOrderClientMode]=useState<'existing'|'new'>('existing');const [paymentForm,setPaymentForm]=useState(false);
 const [characterForm,setCharacterForm]=useState(false);const [teamForm,setTeamForm]=useState(false);
 const [editingCharacterId,setEditingCharacterId]=useState<string|null>(null);
 const [characterDraft,setCharacterDraft]=useState<CharacterDraft>(emptyCharacterDraft());
 const [characterFile,setCharacterFile]=useState<File|null>(null);
 const [characterFilePreview,setCharacterFilePreview]=useState<string|null>(null);
 const [characterRemovePhoto,setCharacterRemovePhoto]=useState(false);
 const [teamDraft,setTeamDraft]=useState({name:'',notes:''});
 const [detailId,setDetailId]=useState<string|null>(null);const [recipientDraft,setRecipientDraft]=useState({name:'',role:'animator' as 'manager'|'animator',chatId:'',teamId:''});
 const [selectedCharacter,setSelectedCharacter]=useState('');const [dayFocus,setDayFocus]=useState('');
 const [selectedTeamId,setSelectedTeamId]=useState('');const [selectedCharacterIds,setSelectedCharacterIds]=useState<string[]>([]);
 const [search,setSearch]=useState(''); const [month,setMonth]=useState(()=>todayUz().slice(0,7));const [alert,setAlert]=useState('');
 const [client,setClient]=useState({name:'',phone:'',source:'Instagram'});
 const [order,setOrder]=useState({clientId:'',program:'День рождения',date:'',start:'16:00',duration:'60',price:'800000',staff:'',costume:'',location:''});
 const [payment,setPayment]=useState({orderId:'',amount:'',date:todayUz(),kind:'payment' as 'payment'|'refund',note:''});
 const [expenseForm,setExpenseForm]=useState(false);const [editingExpenseId,setEditingExpenseId]=useState<string|null>(null);
 const [expense,setExpense]=useState({orderId:'',category:'props' as Expense['category'],amount:'',date:todayUz(),note:''});
 const [auditFilter,setAuditFilter]=useState<'all'|'expense'|'payment'>('all');
 const [expenseCategoryFilter,setExpenseCategoryFilter]=useState<ExpenseCategoryFilter>('all');
 const [expenseSort,setExpenseSort]=useState<ExpenseSort>('date_desc');
 const [staffEmail,setStaffEmail]=useState('');const [staffName,setStaffName]=useState('');
 const [stageNotes,setStageNotes]=useState<Record<string,string>>({});
 const [profileLoaded,setProfileLoaded]=useState(false);

 useEffect(()=>{
  if(!characterFile){setCharacterFilePreview(null);return;}
  const objectUrl=URL.createObjectURL(characterFile);
  setCharacterFilePreview(objectUrl);
  return ()=>URL.revokeObjectURL(objectUrl);
 },[characterFile]);
 useEffect(()=>{
  const db=getSupabase();
  if(!db){setAuthError('Не заданы переменные Supabase. См. README.');setAuthLoading(false);return;}
  let live=true;
  db.auth.getUser().then(({data,error})=>{
    if(!live)return;
    if(error && error.name!=='AuthSessionMissingError')setAuthError(error.message);
    setUser(data.user||null);setAuthLoading(false);
  });
  const {data:{subscription}}=db.auth.onAuthStateChange((_event,session)=>{if(live)setUser(session?.user||null)});
  return ()=>{live=false;subscription.unsubscribe()};
 },[]);
 async function refresh(){
  const db=getSupabase();if(!db)return;
  const [c,o,p,ch,t,as,r,ex,au,pr,sp,oe,oea,pa,osa]=await Promise.all([
    db.from('clients').select('id,name,phone,source').order('created_at',{ascending:false}),
    db.from('orders').select('*').order('event_date',{ascending:true}),
    db.from('payments').select('*').order('created_at',{ascending:false}),
    db.from('characters').select('*').order('name'),
    db.from('teams').select('*').order('name'),
    db.from('order_characters').select('*'),
    db.from('telegram_recipients').select('*').order('name'),
    db.from('expenses').select('*').order('created_at',{ascending:false}),
    db.from('financial_audit').select('*').order('occurred_at',{ascending:false}).limit(500),
    db.from('staff_profiles').select('user_id,display_name,role'),
    db.from('staff_permissions').select('user_id,permission'),
    db.from('order_execution').select('order_id,stage,note,updated_by,updated_at'),
    db.from('order_execution_audit').select('id,order_id,old_stage,new_stage,old_note,new_note,actor_id,occurred_at').order('occurred_at',{ascending:false}).limit(300),
    db.from('permission_audit').select('id,user_id,permission,action,actor_id,occurred_at').order('occurred_at',{ascending:false}).limit(200),
    db.from('order_status_audit').select('id,order_id,previous_status,new_status,actor_id,occurred_at').order('occurred_at',{ascending:false}).limit(200)
  ]);
  const err=c.error||o.error||p.error||ch.error||t.error||as.error||r.error||ex.error||au.error||pr.error||sp.error||oe.error||oea.error||pa.error||osa.error;
  if(err){setAlert('Не удалось получить данные: '+err.message+'. Проверьте подключение и политики RLS.');setProfileLoaded(true);return;}
  setStore({
    clients:(c.data||[]).map(x=>({id:x.id,name:x.name,phone:x.phone,source:x.source})),
    orders:(o.data||[]).map(x=>({id:x.id,clientId:x.client_id,program:x.program,date:x.event_date,start:String(x.start_time).slice(0,5),duration:x.duration_minutes,price:Number(x.price_uzs),status:x.status,staff:x.staff||'',costume:x.costume||'',location:x.location||'',teamId:x.team_id||null})),
    payments:(p.data||[]).map(x=>({id:x.id,orderId:x.order_id,amount:Number(x.amount_uzs),date:x.payment_date,kind:x.kind,note:x.note||'',createdBy:x.created_by||null,createdAt:x.created_at})),
    expenses:(ex.data||[]).map(x=>({id:x.id,orderId:x.order_id||null,category:x.category,amount:Number(x.amount_uzs),date:x.expense_date,note:x.note||'',isVoided:x.is_voided,voidReason:x.void_reason||'',createdBy:x.created_by||null,createdAt:x.created_at,updatedBy:x.updated_by||null,updatedAt:x.updated_at})),
    audit:(au.data||[]).map(x=>({id:x.id,entityType:x.entity_type,entityId:x.entity_id,action:x.action,actorId:x.actor_id||null,occurredAt:x.occurred_at,before:x.before_data,after:x.after_data})),
    profiles:(pr.data||[]).map(x=>({userId:x.user_id,name:x.display_name,role:x.role})),
    characters:(ch.data||[]).map(x=>({id:x.id,name:x.name,notes:x.notes||'',active:x.is_active,category:x.category||'Аниматоры',imageUrl:x.image_url||null,premium:!!x.is_premium,showInApp:!!x.show_in_app})),
    teams:(t.data||[]).map(x=>({id:x.id,name:x.name,notes:x.notes||'',active:x.is_active})),
    assignments:(as.data||[]).map(x=>({orderId:x.order_id,characterId:x.character_id})),
    recipients:(r.data||[]).map(x=>({id:x.id,name:x.name,role:x.role,teamId:x.team_id||null,chatId:x.chat_id,active:x.is_active})),
    permissions:(sp.data||[]).map(x=>({userId:x.user_id,permission:x.permission})),
    permissionAudit:(pa.data||[]).map(x=>({id:x.id,userId:x.user_id,permission:x.permission,action:x.action,actorId:x.actor_id||null,occurredAt:x.occurred_at})),
    statusAudit:(osa.data||[]).map(x=>({id:x.id,orderId:x.order_id,previousStatus:x.previous_status,newStatus:x.new_status,actorId:x.actor_id||null,occurredAt:x.occurred_at})),
    execution:(oe.data||[]).map(x=>({orderId:x.order_id,stage:x.stage,note:x.note||'',updatedBy:x.updated_by||null,updatedAt:x.updated_at})),
    executionAudit:(oea.data||[]).map(x=>({id:x.id,orderId:x.order_id,oldStage:x.old_stage,newStage:x.new_stage,oldNote:x.old_note,newNote:x.new_note,actorId:x.actor_id||null,occurredAt:x.occurred_at}))
  });
  setProfileLoaded(true);
 }
 useEffect(()=>{setProfileLoaded(false);if(user)void refresh();else setStore(seed)},[user]);
 // Return from the full order card to the relevant CRM section.
 useEffect(()=>{
  const requested=new URLSearchParams(window.location.search).get('tab');
  if(requested && nav.some(n=>n.key===requested))setTab(requested as Tab);
 },[]);
 async function signIn(e:React.FormEvent){e.preventDefault();const db=getSupabase();if(!db)return;setAuthError('');setBusy(true);try{
  const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error;
 }catch(e){setAuthError(errorText(e))}finally{setBusy(false)}}
 async function signOut(){await getSupabase()?.auth.signOut()}
 const errorText=(e:unknown)=>e instanceof Error?e.message:'Неизвестная ошибка';
 const totals=useMemo(()=>{const paid=store.payments.reduce((s,p)=>s+(p.kind==='refund'?-p.amount:p.amount),0);const booked=store.orders.filter(o=>!['cancelled','lead'].includes(o.status)).reduce((s,o)=>s+o.price,0);return {paid,booked,remaining:booked-paid}},[store]);
 const expenseTotal=store.expenses.filter(e=>!e.isVoided).reduce((s,e)=>s+e.amount,0);
 const expenseFor=(id:string)=>store.expenses.filter(e=>e.orderId===id&&!e.isVoided).reduce((s,e)=>s+e.amount,0);
 const actorName=(id:string|null)=>id?(store.profiles.find(p=>p.userId===id)?.name||('Пользователь '+id.slice(0,8))):'Неизвестно';
 const expenseLabels:Record<Expense['category'],string>={props:'Реквизит',animators:'Аниматоры',transport:'Транспорт',other:'Другие расходы',dima_salary:'Зарплата Димы'};
 const visibleExpenses=store.expenses
  .filter(e=>expenseCategoryFilter==='all'||e.category===expenseCategoryFilter)
  .slice()
  .sort((a,b)=>{
   if(expenseSort==='amount_desc')return b.amount-a.amount||b.date.localeCompare(a.date);
   if(expenseSort==='category')return expenseLabels[a.category].localeCompare(expenseLabels[b.category],'ru')||b.date.localeCompare(a.date);
   return b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt);
  });
 const visibleActiveExpenses=visibleExpenses.filter(e=>!e.isVoided);
 const visibleExpensesSum=visibleActiveExpenses.reduce((sum,e)=>sum+e.amount,0);
 const paidByOrder=useMemo(()=>{
  const amounts=new Map<string,number>();
  for(const payment of store.payments){
   const amount=payment.kind==='refund'?-payment.amount:payment.amount;
   amounts.set(payment.orderId,(amounts.get(payment.orderId)??0)+amount);
  }
  return amounts;
 },[store.payments]);
 const clientNames=useMemo(()=>new Map(store.clients.map(client=>[client.id,client.name])),[store.clients]);
 const paidFor=(id:string)=>paidByOrder.get(id)??0;
 const nameOf=(id:string)=>clientNames.get(id)||'Клиент не найден';
 const orderInfo=(id:string)=>store.orders.find(o=>o.id===id);
 async function addClient(e:React.FormEvent){if(!can('orders.create')){setAlert('Нет разрешения');return}
  e.preventDefault();if(!client.name.trim()||!client.phone.trim()||!user)return;
  const db=getSupabase();if(!db)return;setBusy(true);setAlert('');
  try{const {error}=await db.from('clients').insert({name:client.name.trim(),phone:client.phone.trim(),source:client.source,created_by:user.id});if(error)throw error;
   await refresh();setClient({name:'',phone:'',source:'Instagram'});setClientForm(false);
  }catch(e){setAlert('Клиент не сохранён: '+errorText(e))}finally{setBusy(false)}
 }
 async function addOrder(e:React.FormEvent){if(!can('orders.create')){setAlert('Нет разрешения');return}
  e.preventDefault();if(!user)return;
  const db=getSupabase();if(!db)return;
  const newMode=orderClientMode==='new';
  if(newMode&&(!client.name.trim()||!client.phone.trim())){setAlert('Укажите имя и телефон нового клиента');return}
  if(!order.date){setAlert('Укажите дату мероприятия');return}
  if(!order.start){setAlert('Укажите время начала');return}
  if(!order.location.trim()){setAlert('Укажите место проведения (адрес мероприятия)');return}
  if(!Number.isFinite(Number(order.price))||Number(order.price)<=0){setAlert('Укажите стоимость больше нуля');return}
  if(!Number.isFinite(Number(order.duration))||Number(order.duration)<15||Number(order.duration)>480){setAlert('Укажите длительность от 15 до 480 минут');return}
  if(!newMode&&!order.clientId){setAlert('Выберите клиента');return}
  if(!selectedTeamId&&selectedCharacterIds.length===0){setAlert('Выберите команду или минимум одного персонажа');return}
  const proposed:Order={id:'',clientId:order.clientId,program:order.program,date:order.date,start:order.start,duration:Number(order.duration),price:Number(order.price),status:'pending',staff:'',costume:'',location:order.location,teamId:selectedTeamId||null};
  const conflict=store.orders.find(x=>!['cancelled','lead'].includes(x.status)&&overlap(x,proposed)&&(
   (selectedTeamId&&x.teamId===selectedTeamId)||selectedCharacterIds.some(id=>store.assignments.some(a=>a.orderId===x.id&&a.characterId===id))));
  if(conflict){setAlert(`Ресурс занят: ${conflict.date}, ${conflict.start}–${bEnd(conflict)} (${conflict.program}). Выберите другого персонажа, команду или время.`);return}
  setBusy(true);setAlert('');
  try{
    const {error}=await db.rpc('create_booking_v05',{
     p_client_id:newMode?null:order.clientId,
     p_client_name:newMode?client.name.trim():'',p_client_phone:newMode?client.phone.trim():'',p_client_source:client.source,
     p_program:order.program,p_event_date:order.date,p_start_time:order.start,p_duration:Number(order.duration),
     p_price:Number(order.price),p_location:order.location.trim(),p_team_id:selectedTeamId||null,p_character_ids:selectedCharacterIds
    });if(error)throw error;
    await refresh();setOrderForm(false);setOrderClientMode('existing');setClient({name:'',phone:'',source:'Instagram'});setSelectedTeamId('');setSelectedCharacterIds([]);
    setOrder({clientId:'',program:'День рождения',date:'',start:'16:00',duration:'60',price:'800000',staff:'',costume:'',location:''});
  }catch(e){const msg=errorText(e);setAlert(msg.includes('BEST_ANIMATOR_')?'Бронирование отклонено: '+msg.replace('BEST_ANIMATOR_','').replaceAll('_',' ')+'. Проверьте доступность команды и персонажей.':'Заказ не сохранён: '+msg);await refresh()}finally{setBusy(false)}
 }
 const currentProfile=store.profiles.find(p=>p.userId===user?.id);
 const isOwner=currentProfile?.role==='owner';
 const can=(permission:string)=>Boolean(isOwner || (currentProfile?.role==='manager'&&store.permissions.some(p=>p.userId===user?.id&&p.permission===permission)));
 const permittedNav=nav.filter(item=>{
  switch(item.key){
   case 'profit':
   case 'staff':return isOwner;
   case 'payments':return can('finance.view_payments');
   case 'expenses':return can('finance.view_expenses');
   case 'audit':return can('audit.view');
   case 'notifications':return can('telegram.manage');
   case 'teams':return can('teams.manage')||can('orders.create');
   default:return true;
  }
 });
 const canManageCharacters=can('catalog.manage');
 const editedCharacter=store.characters.find(c=>c.id===editingCharacterId);
 function openCharacterEditor(item?:Character){
  if(!canManageCharacters){setAlert('Редактировать персонажей могут только владелец и менеджер.');return;}
  setEditingCharacterId(item?.id||null);
  setCharacterDraft(item?{name:item.name,notes:item.notes,category:item.category,active:item.active,premium:item.premium,showInApp:item.showInApp}:emptyCharacterDraft());
  setCharacterFile(null);setCharacterRemovePhoto(false);setCharacterForm(true);setAlert('');
 }
 function selectCharacterPhoto(file:File|null){
  if(file&&(!Object.prototype.hasOwnProperty.call(characterImageTypes,file.type)||file.size>characterImageLimit||file.size===0)){
   setAlert('Допустимы JPG, PNG, WebP размером до 8 МБ.');return;
  }
  setCharacterFile(file);if(file)setCharacterRemovePhoto(false);
 }
 async function saveCharacter(e:React.FormEvent){
  e.preventDefault();
  if(!canManageCharacters){setAlert('Нет прав на изменение каталога');return;}
  const db=getSupabase();if(!db)return;
  const name=characterDraft.name.trim();const category=characterDraft.category.trim();const notes=characterDraft.notes.trim();
  if(!name||name.length>100||!category||category.length>80||notes.length>2000){setAlert('Укажите имя (до 100 символов), категорию (до 80) и примечание (до 2000).');return;}
  const existing=editedCharacter;
  if(editingCharacterId&&!existing){setAlert('Персонаж не найден. Обновите CRM.');return;}
  const hasImage=Boolean(characterFile||(!characterRemovePhoto&&existing?.imageUrl));
  if(characterDraft.showInApp&&(!characterDraft.active||!hasImage)){
   setAlert('Для публикации в Mini App персонаж должен быть активен и иметь фотографию.');return;
  }
  const duplicate=store.characters.some(c=>c.id!==editingCharacterId&&c.name.trim().toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru'));
  if(duplicate){setAlert('Персонаж с таким именем уже существует.');return;}
  if(characterFile&&(!characterImageTypes[characterFile.type]||characterFile.size>characterImageLimit||characterFile.size===0)){
   setAlert('Допустимы JPG, PNG, WebP размером до 8 МБ.');return;
  }
  setBusy(true);setAlert('');
  let uploadedPath:string|null=null;let saved=false;
  try{
   const id=editingCharacterId||crypto.randomUUID();
   let photoUrl=characterRemovePhoto?null:(existing?.imageUrl||null);
   if(characterFile){
    const path=`characters/${id}/${crypto.randomUUID()}.${characterImageTypes[characterFile.type]}`;
    const {error:uploadError}=await db.storage.from(characterBucket).upload(path,characterFile,{
     contentType:characterFile.type,cacheControl:'3600',upsert:false
    });
    if(uploadError)throw new Error('Загрузка фотографии: '+uploadError.message);
    uploadedPath=path;
    photoUrl=db.storage.from(characterBucket).getPublicUrl(path).data.publicUrl;
   }
   const payload={name,notes,category,is_active:characterDraft.active,is_premium:characterDraft.premium,
    show_in_app:characterDraft.showInApp,image_url:photoUrl};
   const result=editingCharacterId
    ?await db.from('characters').update(payload).eq('id',id).select('id').single()
    :await db.from('characters').insert({id,...payload}).select('id').single();
   if(result.error)throw new Error('Сохранение персонажа: '+result.error.message);
   saved=true;
   setCharacterForm(false);setEditingCharacterId(null);setCharacterDraft(emptyCharacterDraft());
   setCharacterFile(null);setCharacterRemovePhoto(false);
   await refresh();
  }catch(err){
   if(uploadedPath&&!saved){
    // Чистим только что загруженный файл, не трогая старые фотографии и историю заказов.
    await db.storage.from(characterBucket).remove([uploadedPath]);
   }
   setAlert('Не удалось сохранить персонажа: '+errorText(err));
  }finally{setBusy(false)}
 }
 async function addResource(kind:'teams',name:string,notes:string){const db=getSupabase();if(!db||!name.trim())return;setBusy(true);setAlert('');const {error}=await db.from(kind).insert({name:name.trim(),notes:notes.trim()});if(error)setAlert('Не удалось сохранить: '+error.message);else {await refresh();setTeamForm(false);setTeamDraft({name:'',notes:''})}setBusy(false)}
 async function toggleResource(kind:'characters'|'teams',id:string,active:boolean){const db=getSupabase();if(!db)return;if(!active&&!window.confirm('Архивировать? История мероприятий сохранится.'))return;const {error}=await db.from(kind).update({is_active:active}).eq('id',id);if(error)setAlert('Ошибка: '+error.message);else await refresh()}
 const characterOrders=(id:string)=>store.orders.filter(o=>store.assignments.some(a=>a.characterId===id&&a.orderId===o.id)&&o.status!=='cancelled'&&o.status!=='lead');
 const teamName=(id:string|null)=>store.teams.find(t=>t.id===id)?.name||'Не назначена';
 const characterNames=(o:Order)=>store.assignments.filter(a=>a.orderId===o.id).map(a=>store.characters.find(c=>c.id===a.characterId)?.name||'Персонаж').join(', ');
 const selectedCharacterInfo=store.characters.find(c=>c.id===selectedCharacter);
 const focusDate=dayFocus||(month+'-01');
 const focusBookings=selectedCharacter?characterOrders(selectedCharacter).filter(o=>o.date===focusDate):[];
 const timeSlots=Array.from({length:15},(_,i)=>i+8).map(h=>{const start=h*60;const clashes=focusBookings.filter(o=>{const [oh,om]=o.start.split(':').map(Number);return start<oh*60+om+o.duration&&start+60>oh*60+om});return {hour:`${String(h).padStart(2,'0')}:00`,clashes}});
 const executionByOrder=useMemo(()=>new Map(store.execution.map(row=>[row.orderId,row])),[store.execution]);
 const executionStage=(orderId:string)=>executionByOrder.get(orderId);
 const pendingExecution=store.orders.filter(o=>o.status!=='cancelled'&&o.status!=='done'&&executionStage(o.id)?.stage!=='performed');
 async function togglePermission(target:string,permission:string,enabled:boolean){
  if(!isOwner||!user)return;
  const db=getSupabase();if(!db)return;
  setBusy(true);setAlert('');
  try{
   const {error}=enabled?await db.from('staff_permissions').insert({user_id:target,permission,granted_by:user.id})
    :await db.from('staff_permissions').delete().eq('user_id',target).eq('permission',permission);
   if(error)throw error;
   await refresh();
  }catch(e){setAlert('Не удалось изменить право: '+errorText(e))}finally{setBusy(false)}
 }
 async function inviteStaff(e:React.FormEvent){
  e.preventDefault();if(!isOwner)return;
  const db=getSupabase();if(!db)return;
  setBusy(true);setAlert('');
  try{
   const {data}=await db.auth.getSession();const token=data.session?.access_token;
   if(!token)throw new Error('Войдите заново');
   const response=await fetch('/api/staff/invite',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({email:staffEmail,name:staffName})});
   const json=await response.json();if(!response.ok)throw new Error(json.error||'INVITE_FAILED');
   setStaffEmail('');setStaffName('');await refresh();
   setAlert('Приглашение отправлено. Сотрудник должен открыть письмо и установить пароль.');
  }catch(e){setAlert('Не удалось пригласить сотрудника: '+errorText(e))}finally{setBusy(false)}
 }
 async function saveExecution(orderId:string,stage:string){
  if(!can('execution.update')){setAlert('Нет разрешения на изменение исполнения заказа');return}
  const db=getSupabase();if(!db)return;
  const note=stageNotes[orderId]??executionStage(orderId)?.note??'';
  setBusy(true);setAlert('');
  try{
   const {error}=await db.from('order_execution').upsert({order_id:orderId,stage,note});
   if(error)throw error;
   await refresh();
   setAlert('Этап исполнения сохранён и записан в историю');
  }catch(e){setAlert('Не удалось сохранить исполнение: '+errorText(e))}finally{setBusy(false)}
 }
 async function changePassword(e:React.FormEvent){
  e.preventDefault();const form=e.currentTarget as HTMLFormElement;
  const input=form.elements.namedItem('newPassword') as HTMLInputElement | null;
  const pwd=input?.value||'';
  if(pwd.length<12){setAlert('Пароль должен содержать минимум 12 символов');return}
  const db=getSupabase();if(!db)return;
  setBusy(true);const {error}=await db.auth.updateUser({password:pwd});setBusy(false);
  if(error)setAlert('Ошибка смены пароля: '+error.message);
  else{form.reset();setAlert('Пароль обновлён')}
 }
 async function addPayment(e:React.FormEvent){
  e.preventDefault();if(!user)return;if(!can(payment.kind==='refund'?'finance.record_refund':'finance.record_payment')){setAlert('Нет разрешения на эту финансовую операцию');return}const db=getSupabase();if(!db)return;
  const amount=Number(payment.amount);if(!payment.orderId||!Number.isSafeInteger(amount)||amount<=0){setAlert('Укажите корректную сумму');return}
  const current=store.orders.find(o=>o.id===payment.orderId);
  if(!current||current.status==='cancelled'){setAlert('Нельзя провести платеж по отменённому заказу');return}
  const previous=store.payments.filter(p=>p.orderId===payment.orderId).reduce((s,p)=>s+(p.kind==='refund'?-p.amount:p.amount),0);
  if(payment.kind==='payment'&&previous+amount>current.price){setAlert('Оплата превышает сумму заказа');return}
  if(payment.kind==='refund'&&amount>previous){setAlert('Возврат превышает полученную сумму');return}
  setBusy(true);setAlert('');try{const {error}=await db.from('payments').insert({order_id:payment.orderId,amount_uzs:amount,payment_date:payment.date,kind:payment.kind,note:payment.note,created_by:user.id});if(error)throw error;
    await refresh();setPaymentForm(false);setPayment(p=>({...p,orderId:'',amount:'',note:'',date:todayUz()}));
  }catch(e){setAlert('Платёж не сохранён: '+errorText(e))}finally{setBusy(false)}
 }
 async function saveExpense(e:React.FormEvent){
  e.preventDefault();if(!can(editingExpenseId?'finance.edit_expense':'finance.create_expense')){setAlert('Нет разрешения на эту операцию');return}const db=getSupabase();if(!db||!user)return;
  const amount=Number(expense.amount);
  const salary=expense.category==='dima_salary';
  if(salary&&!isOwner){setAlert('Зарплату Димы может учитывать только владелец');return}
  if((!salary&&!expense.orderId)||!Number.isSafeInteger(amount)||amount<=0||!expense.date){setAlert('Укажите дату, сумму и заказ (для расходов по мероприятиям)');return}
  if(salary&&!expense.note.trim()){setAlert('Укажите период выплаты зарплаты Диме в примечании');return}
  if(expense.note.length>2000){setAlert('Примечание должно быть короче 2000 символов');return}
  const existing=editingExpenseId?store.expenses.find(x=>x.id===editingExpenseId):undefined;
  if(existing?.isVoided){setAlert('Отменённый расход нельзя изменять');return}
  setBusy(true);setAlert('');try{
    const payload={order_id:salary?null:expense.orderId,category:expense.category,amount_uzs:amount,expense_date:expense.date,note:expense.note.trim()};
    const {error}=existing?await db.from('expenses').update(payload).eq('id',existing.id):await db.from('expenses').insert({...payload,created_by:user.id});
    if(error)throw error;
    await refresh();setExpenseForm(false);setEditingExpenseId(null);setExpense({orderId:'',category:'props',amount:'',date:todayUz(),note:''});
  }catch(err){setAlert('Расход не сохранён: '+errorText(err))}finally{setBusy(false)}
 }
 function beginExpenseEdit(item:Expense){if(!can('finance.edit_expense'))return;setEditingExpenseId(item.id);setExpense({orderId:item.orderId||'',category:item.category,amount:String(item.amount),date:item.date,note:item.note});setExpenseForm(true)}
 async function voidExpense(item:Expense){
  if(!can('finance.void_expense')){setAlert('Отмена расхода доступна только с разрешения владельца');return}
  const reason=window.prompt('Причина отмены расхода (обязательно):');if(reason===null)return;
  if(!reason.trim()){setAlert('Укажите причину отмены');return}
  const db=getSupabase();if(!db)return;setBusy(true);setAlert('');try{
   const {error}=await db.from('expenses').update({is_voided:true,void_reason:reason.trim()}).eq('id',item.id).eq('is_voided',false);
   if(error)throw error;await refresh();
  }catch(e){setAlert('Отмена расхода не удалась: '+errorText(e))}finally{setBusy(false)}
 }
 async function setStatus(id:string,status:Order['status']){if(!can('orders.update_status')||(status==='cancelled'&&!can('orders.cancel'))||(status==='done'&&!can('orders.complete'))){setAlert('Нет разрешения на это действие');return}const db=getSupabase();if(!db)return;const {error}=await db.from('orders').update({status}).eq('id',id);if(error)setAlert('Не удалось изменить статус: '+error.message);else await refresh()}
 async function addRecipient(e:React.FormEvent){e.preventDefault();if(!can('telegram.manage'))return;const db=getSupabase();if(!db)return;setBusy(true);setAlert('');const {error}=await db.from('telegram_recipients').insert({name:recipientDraft.name.trim(),role:recipientDraft.role,team_id:recipientDraft.role==='animator'?(recipientDraft.teamId||null):null,chat_id:recipientDraft.chatId.trim()});if(error)setAlert('Telegram: '+error.message);else {setRecipientDraft({name:'',role:'animator',chatId:'',teamId:''});await refresh()}setBusy(false)}
 async function disableRecipient(id:string){if(!can('telegram.manage'))return;const db=getSupabase();if(!db)return;const {error}=await db.from('telegram_recipients').update({is_active:false}).eq('id',id);if(error)setAlert(error.message);else await refresh()}
 function openOrderCard(orderId:string){window.location.assign('/orders/'+encodeURIComponent(orderId))}
 const first=new Date(Number(month.slice(0,4)),Number(month.slice(5,7))-1,1);const daysInMonth=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();const offset=(first.getDay()+6)%7;
 if(authLoading)return <div className="authPage"><div className="authCard">Подключаем Double Bubble Show CRM…</div></div>;
 if(!user)return <div className="authPage"><div className="authCard"><div className="authBrand"><img className="authBrandLogo" src="/dbs-logo.png" alt="Double Bubble Show"/><span>CRM / cloud v1.4.1</span></div><h1>Вход в CRM</h1><p>Единые заказы и платежи доступны только сотрудникам.</p><form onSubmit={signIn} className="form"><Field label="Email сотрудника"><input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></Field><Field label="Пароль"><input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></Field>{authError&&<p className="authError">{authError}</p>}<button className="primary" disabled={busy}>{busy?'Входим…':'Войти'}</button></form><small>Личный доступ выдаёт владелец через раздел «Сотрудники и права».</small></div></div>;
 if(!profileLoaded)return <div className="authPage"><div className="authCard">Загружаем права сотрудника…</div></div>;
 if(!currentProfile)return <div className="authPage"><div className="authCard"><h2>Доступ к CRM не предоставлен</h2><p>{alert||'Попросите владельца добавить профиль сотрудника.'}</p><button className="primary" onClick={signOut}>Выйти</button></div></div>;
 return <div className="shell"><aside className="sidebar"><div className="logo"><img className="sidebarBrandLogo" src="/dbs-logo.png" alt="Double Bubble Show"/><small>CRM / cloud v1.4.1</small></div><div className="nav">{permittedNav.map(({key,label,icon:Icon})=><button key={key} className={tab===key?'navitem active':'navitem'} onClick={()=>{setTab(key);setSearch('')}}><Icon size={19}/>{label}</button>)}</div><div className="sidebottom">Облачная CRM<br/>Данные хранятся в Supabase.<br/>Доступ только для авторизованных сотрудников.</div></aside>
 <main className="main"><div className="topbar"><div><span className="eyebrow">ОПЕРАЦИОННАЯ ПАНЕЛЬ</span><h1>{nav.find(n=>n.key===tab)?.label}</h1></div><div className="right"><span className="pill">● Облако</span><button className="ghost" onClick={signOut}>Выйти</button><span className="userAvatar"><img src="/dbs-avatar.png" alt="DB"/></span></div></div>
 {alert&&<div className="alert"><AlertTriangle size={18}/>{alert}<button onClick={()=>setAlert('')}>×</button></div>}
 {tab==='cabinet'&&<section className="panel"><div className="sectionheading"><div><h3>Личный кабинет · {currentProfile.name}</h3><p className="muted">{isOwner?'Владелец · полный контроль и управление правами':'Менеджер · действия в пределах выданных разрешений'}</p></div></div>
 <div className="stats compact"><Kpi label="Всего заказов" value={String(store.orders.length)}/><Kpi label="Ожидают исполнения" value={String(pendingExecution.length)}/><Kpi label="Программы проведены" value={String(store.execution.filter(x=>x.stage==='performed').length)}/><Kpi label="Чистые поступления" value={can('finance.view_payments')?money(totals.paid):'Нет доступа'}/></div>
 <div className="sectionheading"><h3>Ближайшие мероприятия — контроль</h3><button className="ghost" onClick={()=>setTab('execution')}>Контроль исполнения <ArrowRight size={16}/></button></div>
 <div className="cabinetTasks">{pendingExecution.slice().sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)).slice(0,12).map(o=><div className="cabinetTask" key={o.id}><div><strong>{nameOf(o.clientId)} · {o.program}</strong><small>{o.date} · {o.start} · {o.location}</small><small>Этап: {stageTitles[executionStage(o.id)?.stage||'new']}</small></div><button className="ghost" onClick={()=>openOrderCard(o.id)}>Заказ</button></div>)}{pendingExecution.length===0&&<Empty label="Нет открытых мероприятий"/>}</div>
 <hr className="cabinetDivider"/><form className="form" onSubmit={changePassword} style={{maxWidth:410}}><h3>Безопасность учётной записи</h3><Field label="Установить новый пароль (от 12 символов)"><input name="newPassword" type="password" minLength={12} autoComplete="new-password" required/></Field><button className="primary" disabled={busy}>Изменить пароль</button></form>
 </section>}
 {tab==='execution'&&<section className="panel"><div className="sectionheading"><div><h3>Контроль исполнения заказов</h3><p className="muted">Каждый этап фиксируется в истории. Завершение основного статуса заказа утверждает владелец.</p></div></div>
 <div className="executionList">{store.orders.filter(o=>o.status!=='cancelled').slice().sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)).map(o=>{const ex=executionStage(o.id);return <div className="executionRow" key={o.id}><div><strong>{nameOf(o.clientId)} · {o.program}</strong><small>{o.date} {o.start} · {o.location}</small><small>Менял: {ex?.updatedBy?actorName(ex.updatedBy):'Никто'} · {ex?.updatedAt?new Date(ex.updatedAt).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'}):'—'}</small></div><div className="executionControls"><select disabled={!can('execution.update')||busy} value={ex?.stage||'new'} onChange={e=>void saveExecution(o.id,e.target.value)}>{Object.entries(stageTitles).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select><input maxLength={2000} disabled={!can('execution.update')||busy} placeholder="Комментарий о выполнении" value={stageNotes[o.id]??ex?.note??''} onChange={e=>setStageNotes(v=>({...v,[o.id]:e.target.value}))}/><button className="ghost" disabled={!can('execution.update')||busy} onClick={()=>void saveExecution(o.id,ex?.stage||'new')}>Сохранить заметку</button><button className="ghost" onClick={()=>openOrderCard(o.id)}>Заказ</button></div></div>})}{store.orders.filter(o=>o.status!=='cancelled').length===0&&<Empty label="Нет действующих заказов"/>}</div>
 {isOwner&&<><h3 style={{marginTop:24}}>Журнал выполнения</h3><div className="tablewrap"><table><thead><tr><th>Дата и время</th><th>Заказ</th><th>Сотрудник</th><th>Было</th><th>Стало</th></tr></thead><tbody>{store.executionAudit.slice(0,50).map(e=><tr key={e.id}><td>{new Date(e.occurredAt).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})}</td><td>{e.orderId.slice(0,8)}</td><td>{actorName(e.actorId)}</td><td>{stageTitles[e.oldStage||'new']||'—'}</td><td>{stageTitles[e.newStage]}{e.newNote&&<small>{e.newNote}</small>}</td></tr>)}</tbody></table></div><h3 style={{marginTop:24}}>История статусов заказов</h3><div className="tablewrap"><table><thead><tr><th>Когда</th><th>Заказ</th><th>Сотрудник</th><th>Было</th><th>Стало</th></tr></thead><tbody>{store.statusAudit.slice(0,100).map(e=><tr key={e.id}><td>{new Date(e.occurredAt).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})}</td><td>{e.orderId.slice(0,8)}</td><td>{actorName(e.actorId)}</td><td>{statLabel[e.previousStatus as Order['status']]||e.previousStatus}</td><td>{statLabel[e.newStatus as Order['status']]||e.newStatus}</td></tr>)}</tbody></table></div></>}
 </section>}
 {tab==='staff'&&isOwner&&<section className="panel"><div className="sectionheading"><div><h3>Сотрудники и права</h3><p className="muted">Только владелец выдаёт и отзывает разрешения. Все изменения записываются в журнал.</p></div></div>
 <form onSubmit={inviteStaff} className="form staffInvite"><h4>Пригласить нового менеджера</h4><Field label="Имя"><input value={staffName} required minLength={2} onChange={e=>setStaffName(e.target.value)} placeholder="Например, Дима"/></Field><Field label="Email сотрудника"><input type="email" value={staffEmail} required onChange={e=>setStaffEmail(e.target.value)} placeholder="email@example.com"/></Field><button className="primary" type="submit" disabled={busy}>Отправить приглашение</button><p className="hint">Нужна серверная переменная SUPABASE_SERVICE_ROLE_KEY в Vercel. Письмо отправляет Supabase Auth, пароль сотрудник задаёт самостоятельно.</p></form>
 {store.profiles.map(p=><div className="staffCard" key={p.userId}><div className="sectionheading"><div><h4>{p.name}</h4><p className="muted">{p.role==='owner'?'Владелец':p.role==='manager'?'Менеджер':'Аниматор'} · {p.userId.slice(0,8)}</p></div></div>{p.role==='manager'&&<div className="permissionsGrid">{accessDefinitions.map(([permission,label])=><label key={permission} className="permissionItem"><input disabled={busy} type="checkbox" checked={store.permissions.some(x=>x.userId===p.userId&&x.permission===permission)} onChange={e=>void togglePermission(p.userId,permission,e.target.checked)}/><span>{label}</span></label>)}</div>}{p.role==='owner'&&<p className="hint">Полные права владельца. Управление владельцем недоступно из этого кабинета.</p>}</div>)}
 <h3>История предоставления прав</h3><div className="tablewrap"><table><thead><tr><th>Когда</th><th>Кому</th><th>Разрешение</th><th>Действие</th><th>Кто изменил</th></tr></thead><tbody>{store.permissionAudit.map(a=><tr key={a.id}><td>{new Date(a.occurredAt).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})}</td><td>{actorName(a.userId)}</td><td>{accessDefinitions.find(([key])=>key===a.permission)?.[1]||a.permission}</td><td>{a.action==='GRANT'?'Выдано':'Отозвано'}</td><td>{actorName(a.actorId)}</td></tr>)}</tbody></table></div>
 </section>}
 {tab==='dashboard'&&<><div className="intro"><div><h2>Управление мероприятиями без хаоса</h2><p>Контролируйте заявки, бронирования, клиентов и оплаты в одном месте.</p></div><button className="primary" disabled={!can('orders.create')} onClick={()=>{setTab('orders');setOrderForm(true)}}><Plus size={18}/> Новый заказ</button></div><div className="stats"><Kpi label="Клиентов в базе" value={String(store.clients.length)} icon={<Users size={22}/>}/><Kpi label="Заказов" value={String(store.orders.length)} icon={<ClipboardList size={22}/>}/><Kpi label="Получено оплат · всё время" value={can('finance.view_payments')?money(totals.paid):'Нет доступа'} icon={<Wallet size={22}/>}/><Kpi label="Остаток по броням" value={can('finance.view_payments')?money(totals.remaining):'Нет доступа'} icon={<CalendarDays size={22}/>}/></div><FinanceDashboard expenses={store.expenses} payments={store.payments} orders={store.orders} clients={store.clients} canViewExpenses={can('finance.view_expenses')} canViewPayments={can('finance.view_payments')} categoryFilter={expenseCategoryFilter} onCategoryFilterChange={setExpenseCategoryFilter} onOpenExpenses={()=>setTab('expenses')}/><section className="panel"><div className="sectionheading"><h3>Ближайшие мероприятия</h3><button className="ghost" onClick={()=>setTab('calendar')}>Открыть календарь <ArrowRight size={16}/></button></div><OrderTable orders={store.orders.filter(o=>o.status!=='cancelled'&&o.status!=='done'&&executionStage(o.id)?.stage!=='performed').slice().sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)).slice(0,6)} nameOf={nameOf} paidFor={paidFor} executionDone={id=>executionStage(id)?.stage==='performed'} setStatus={setStatus} openDetail={openOrderCard} canChangeStatus={can('orders.update_status')} canCancel={can('orders.cancel')} canComplete={can('orders.complete')}/></section></>}
 {tab==='clients'&&<section className="panel"><div className="sectionheading"><div><h3>Клиенты</h3><p className="muted">Контакты и источники обращений</p></div><button className="primary" disabled={!can('orders.create')} onClick={()=>setClientForm(true)}><Plus size={18}/> Добавить клиента</button></div><div className="tablewrap"><table><thead><tr><th>Клиент</th><th>Телефон</th><th>Источник</th><th>Заказов</th></tr></thead><tbody>{store.clients.map(c=><tr key={c.id}><td className="strong">{c.name}</td><td>{c.phone}</td><td>{c.source}</td><td>{store.orders.filter(o=>o.clientId===c.id).length}</td></tr>)}</tbody></table></div></section>}
 {tab==='orders'&&<section className="panel"><div className="sectionheading"><div><h3>Заказы и бронирования</h3><p className="muted">Все заявки и мероприятия</p></div><button className="primary" disabled={!can('orders.create')} onClick={()=>setOrderForm(true)}><Plus size={18}/> Новый заказ</button></div><OrdersList search={search} setSearch={setSearch} orders={store.orders} nameOf={nameOf} paidFor={paidFor} executionDone={id=>executionStage(id)?.stage==='performed'} setStatus={setStatus} openDetail={openOrderCard} canChangeStatus={can('orders.update_status')} canCancel={can('orders.cancel')} canComplete={can('orders.complete')}/></section>}
 {tab==='calendar'&&<section className="panel"><div className="sectionheading"><div><h3>Календарь мероприятий</h3><p className="muted">Планирование заказов по дням</p></div><input aria-label="Месяц" type="month" value={month} onChange={e=>setMonth(e.target.value)}/></div><div className="calendar">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><div className="dayhead" key={d}>{d}</div>)}{Array.from({length:offset},(_,i)=><div key={'x'+i} className="day empty"/>)}{Array.from({length:daysInMonth},(_,i)=>{const d=`${month}-${String(i+1).padStart(2,'0')}`;const events=store.orders.filter(o=>o.date===d&&o.status!=='cancelled');return <div className="day" key={d}><span className="daynum">{i+1}</span>{events.map(o=><button type="button" className="event eventButton" onClick={()=>openOrderCard(o.id)} key={o.id} title={`${nameOf(o.clientId)} — ${o.program}`}>{o.start} {o.program} · {characterNames(o)||o.costume||"Без персонажа"} · {teamName(o.teamId)}</button>)}</div>})}</div></section>}
 {tab==='characters'&&<section className="panel"><div className="sectionheading"><div><h3>Каталог персонажей</h3><p className="muted">Фото и категории автоматически поступают из Supabase · {store.characters.length} персонажей · {store.characters.filter(c=>!!c.imageUrl).length} с фото</p></div><button className="primary" onClick={()=>openCharacterEditor()} disabled={!canManageCharacters}><Plus size={17}/> Добавить персонажа</button></div><div className="resourceGrid characterCatalogGrid">{store.characters.map(c=><div className="resourceCard characterCatalogCard" key={c.id}><CharacterThumb name={c.name} src={c.imageUrl}/><div className="characterCatalogDetails"><div className="resourceHead"><strong>{c.name}</strong><span className={c.active?'resourceActive':'resourceArchived'}>{c.active?'Активен':'Архив'}</span></div><span className="characterCategory">{c.category}</span><div className="characterBadges"><span className={c.showInApp?'characterPublished':'characterHidden'}>{c.showInApp?'В Mini App':'Скрыт в Mini App'}</span>{c.premium&&<span className="characterPremium">Премиум</span>}</div>{c.notes&&<p className="characterNotes" title={c.notes}>{c.notes}</p>}<p>Мероприятий: {characterOrders(c.id).length}</p><div className="resourceActions"><button onClick={()=>{setSelectedCharacter(c.id);setTab('characterCalendar');setDayFocus(month+'-01')}}>Календарь</button><button type="button" disabled={!canManageCharacters} onClick={()=>openCharacterEditor(c)}>Изменить</button><button disabled={!canManageCharacters} onClick={()=>toggleResource('characters',c.id,!c.active)}>{c.active?'Архивировать':'Восстановить'}</button></div></div></div>)}</div>{store.characters.length===0&&<Empty label="Добавьте первого персонажа"/>}</section>}
 {tab==='characterCalendar'&&<section className="panel"><div className="sectionheading"><div><h3>Календарь персонажа</h3><p className="muted">Цветные брони и свободные часовые интервалы выбранного дня</p></div><button className="ghost" onClick={()=>setTab('characters')}>← К персонажам</button></div><div className="calendarControls"><Field label="Персонаж"><select value={selectedCharacter} onChange={e=>setSelectedCharacter(e.target.value)}><option value="">Выберите персонажа</option>{store.characters.map(c=><option key={c.id} value={c.id}>{c.name}{c.active?'':' (архив)'}</option>)}</select></Field><Field label="Месяц"><input type="month" value={month} onChange={e=>{setMonth(e.target.value);setDayFocus(e.target.value+'-01')}}/></Field><Field label="Выбранный день"><input type="date" value={focusDate} onChange={e=>{setDayFocus(e.target.value);setMonth(e.target.value.slice(0,7))}}/></Field></div><div className="calendar">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><div className="dayhead" key={d}>{d}</div>)}{Array.from({length:offset},(_,i)=><div key={'blank'+i} className="day empty"/>)}{Array.from({length:daysInMonth},(_,i)=>{const d=`${month}-${String(i+1).padStart(2,'0')}`;const bookings=selectedCharacter?characterOrders(selectedCharacter).filter(o=>o.date===d):[];return <button type="button" className={'day calendarClick '+(focusDate===d?'calendarSelected':'')} key={d} onClick={()=>setDayFocus(d)}><span className="daynum">{i+1}</span>{bookings.map(o=><div className="event" key={o.id} title={`${o.start} ${nameOf(o.clientId)}: ${o.program}`}>{o.start} {nameOf(o.clientId)}</div>)}</button>})}</div>{selectedCharacter&&<div className="availability"><h3>{selectedCharacterInfo?.name} · {focusDate}</h3><p className="muted">Почасовая доступность: слот занят даже при частичном пересечении с мероприятием.</p><div className="slotGrid">{timeSlots.map(slot=><div className={'slot '+(slot.clashes.length?'occupied':'freeSlot')} key={slot.hour}><strong>{slot.hour}</strong><span>{slot.clashes.length?'Занят':'Свободен'}</span>{slot.clashes.map(o=><button type="button" className="slotOrder" key={o.id} onClick={()=>setDetailId(o.id)}>{o.start}–{bEnd(o)} · {nameOf(o.clientId)} · {o.location}</button>)}</div>)}</div></div>}</section>}
 {tab==='notifications'&&<section className="panel"><div className="sectionheading"><div><h3>Telegram-напоминания</h3><p className="muted">Каждый день в 08:00 по времени Узбекистана — менеджеру все мероприятия, аниматору только его команду.</p></div></div><p className="hint">Получатель должен сначала написать вашему Telegram-боту /start. Вносите только проверенные цифровые chat ID. Отправка включится после настройки токена и CRON_SECRET в Vercel.</p><form className="form recipientForm" onSubmit={addRecipient}><Field label="Имя получателя"><input required value={recipientDraft.name} onChange={e=>setRecipientDraft({...recipientDraft,name:e.target.value})}/></Field><Field label="Роль"><select value={recipientDraft.role} onChange={e=>setRecipientDraft({...recipientDraft,role:e.target.value as 'manager'|'animator'})}><option value="manager">Менеджер (все заказы)</option><option value="animator">Аниматор (заказы команды)</option></select></Field>{recipientDraft.role==='animator'&&<Field label="Команда"><select required value={recipientDraft.teamId} onChange={e=>setRecipientDraft({...recipientDraft,teamId:e.target.value})}><option value="">Выберите команду</option>{store.teams.filter(t=>t.active).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}<Field label="Telegram Chat ID"><input required pattern="-?[0-9]+" value={recipientDraft.chatId} onChange={e=>setRecipientDraft({...recipientDraft,chatId:e.target.value})} placeholder="Например: 123456789"/></Field><button className="primary" type="submit" disabled={busy}>Добавить получателя</button></form><div className="tablewrap"><table><thead><tr><th>Получатель</th><th>Роль</th><th>Команда</th><th>Состояние</th><th></th></tr></thead><tbody>{store.recipients.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.role==='manager'?'Менеджер':'Аниматор'}</td><td>{r.teamId?teamName(r.teamId):'Все мероприятия'}</td><td>{r.active?'Активен':'Отключён'}</td><td>{r.active&&<button className="ghost" onClick={()=>disableRecipient(r.id)}>Отключить</button>}</td></tr>)}</tbody></table></div></section>}
 {tab==='expenses'&&<section className="panel"><div className="sectionheading"><div><h3>Расходы по заказам</h3><p className="muted">Реквизит · Аниматоры · Транспорт · Другие расходы · Зарплата Димы. Зарплата учитывается отдельно от заказов.</p></div><button className="primary" disabled={!can('finance.create_expense')} onClick={()=>{setEditingExpenseId(null);setExpense({orderId:'',category:'props',amount:'',date:todayUz(),note:''});setExpenseForm(true)}}><Plus size={18}/> Добавить расход</button></div>
 <div className="expenseFilterBar">
 <div className="expenseFilterHeading"><strong>Фильтр расходов</strong><span>Выберите тип и порядок отображения</span></div>
  <label className="expenseFilterField"><span>Тип расходов</span>
   <select aria-label="Фильтр расходов по типу" value={expenseCategoryFilter} onChange={e=>setExpenseCategoryFilter(e.target.value as ExpenseCategoryFilter)}>
    <option value="all">Все категории</option>
    {(Object.keys(expenseLabels) as Expense['category'][]).map(key=><option key={key} value={key}>{expenseLabels[key]}</option>)}
   </select>
  </label>
  <label className="expenseFilterField"><span>Сортировать</span>
   <select aria-label="Сортировка расходов" value={expenseSort} onChange={e=>setExpenseSort(e.target.value as ExpenseSort)}>
    <option value="date_desc">Сначала новые</option>
    <option value="amount_desc">Сначала крупные суммы</option>
    <option value="category">По категориям</option>
   </select>
  </label>
  <div className="expenseFilterTotal">
   <span>Показано {visibleExpenses.length} записей · действующих {visibleActiveExpenses.length}</span>
   <strong>{money(visibleExpensesSum)}</strong>
  </div>
  {(expenseCategoryFilter!=='all'||expenseSort!=='date_desc')&&<button type="button" className="ghost" onClick={()=>{setExpenseCategoryFilter('all');setExpenseSort('date_desc')}}>Сбросить</button>}
 </div>
 <div className="stats compact"><Kpi label="Всего расходов" value={money(expenseTotal)}/><Kpi label="Поступило оплат" value={money(totals.paid)}/><Kpi label="Денежный результат" value={money(totals.paid-expenseTotal)}/><Kpi label="Зарплата Димы" value={money(store.expenses.filter(x=>x.category==='dima_salary'&&!x.isVoided).reduce((sum,x)=>sum+x.amount,0))}/></div>
 <div className="tablewrap"><table><thead><tr><th>Дата</th><th>Клиент / мероприятие</th><th>Категория</th><th>Сумма</th><th>Примечание</th><th>Кто внёс</th><th>Статус / действие</th></tr></thead><tbody>{visibleExpenses.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.orderId?<><button className="orderLink" onClick={()=>setDetailId(x.orderId!)}>{nameOf(orderInfo(x.orderId!)?.clientId||'')}</button><small>{orderInfo(x.orderId!)?.location||'Место не указано'}</small></>:<strong>Общие расходы · Зарплата Димы</strong>}</td><td>{expenseLabels[x.category]}</td><td className="strong">{money(x.amount)}</td><td>{x.note||'—'}</td><td>{actorName(x.createdBy)}<small>{new Date(x.createdAt).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})}</small></td><td>{x.isVoided?<span className="resourceArchived">Отменён: {x.voidReason}</span>:<div className="expenseActions"><button disabled={!can('finance.edit_expense')||(x.category==='dima_salary'&&!isOwner)} onClick={()=>beginExpenseEdit(x)}>Изменить</button><button disabled={!can('finance.void_expense')} onClick={()=>void voidExpense(x)}>Отменить</button></div>}</td></tr>)}</tbody></table>{visibleExpenses.length===0&&<Empty label={expenseCategoryFilter==='all'?'Расходов пока нет':'По выбранной категории расходов нет'}/>}</div></section>}
 {tab==='audit'&&<section className="panel"><div className="sectionheading"><div><h3>История финансовых операций</h3><p className="muted">Кто и когда создал платёж или изменил расход. Журнал формируется триггерами Supabase.</p></div><select value={auditFilter} onChange={e=>setAuditFilter(e.target.value as typeof auditFilter)}><option value="all">Все операции</option><option value="expense">Только расходы</option><option value="payment">Только платежи</option></select></div><div className="tablewrap"><table><thead><tr><th>Дата и время (UZT)</th><th>Сотрудник</th><th>Операция</th><th>Заказ</th><th>Было</th><th>Стало</th></tr></thead><tbody>{store.audit.filter(a=>auditFilter==='all'||a.entityType===auditFilter).map(a=>{const before=a.before;const after=a.after;const orderId=String(after?.order_id||before?.order_id||'');return <tr key={a.id}><td>{new Date(a.occurredAt).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})}</td><td>{actorName(a.actorId)}</td><td>{a.entityType==='payment'?'Платёж':'Расход'} · {a.action==='INSERT'?'Создание':a.action==='UPDATE'?'Изменение':a.action}</td><td><button className="orderLink" onClick={()=>setDetailId(orderId)}>{nameOf(orderInfo(orderId)?.clientId||'')}</button></td><td>{before?<><strong>{money(Number(before.amount_uzs||0))}</strong><small>{String(before.category||before.kind||'')} · {String(before.note||'')}{before.is_voided?' · отменён':''}</small></>:'—'}</td><td>{after?<><strong>{money(Number(after.amount_uzs||0))}</strong><small>{String(after.category||after.kind||'')} · {String(after.note||'')}{after.is_voided?' · отменён':''}</small></>:'—'}</td></tr>})}</tbody></table>{store.audit.length===0&&<Empty label="Операций пока нет"/>}</div><p className="hint">Показаны последние 500 событий. Ранее созданные платежи не будут автоматически добавлены в журнал изменений, но автор записи сохранён.</p></section>}
 {tab==='profit'&&(isOwner ? <ProfitPanel key={user.id} userId={user.id}/> : <p className="panel">Раздел доступен только владельцу.</p>)}
 {tab==='payments'&&<section className="panel"><div className="sectionheading"><div><h3>Учёт платежей</h3><p className="muted">Поступления, возвраты и история операций</p></div><button className="primary" disabled={!can('finance.record_payment')&&!can('finance.record_refund')} onClick={()=>{setPayment({...payment,kind:'payment',date:todayUz()});setPaymentForm(true)}}><Plus size={18}/> Записать платёж</button></div><div className="stats compact"><Kpi label="Поступления за всё время" value={money(store.payments.filter(p=>p.kind==='payment').reduce((s,p)=>s+p.amount,0))}/><Kpi label="Возвраты" value={money(store.payments.filter(p=>p.kind==='refund').reduce((s,p)=>s+p.amount,0))}/><Kpi label="Чистое поступление" value={money(totals.paid)}/></div><div className="tablewrap"><table><thead><tr><th>Дата</th><th>Заказ</th><th>Клиент</th><th>Место мероприятия</th><th>Тип</th><th>Сумма</th><th>Примечание</th><th>Принял сотрудник</th></tr></thead><tbody>{store.payments.map(p=><tr key={p.id}><td>{p.date}</td><td>{p.orderId}</td><td>{nameOf(orderInfo(p.orderId)?.clientId||'')}</td><td>{orderInfo(p.orderId)?.location||'Не указано'}</td><td>{p.kind==='payment'?'Оплата':'Возврат'}</td><td className="strong">{p.kind==='refund'?'-':''}{money(p.amount)}</td><td>{p.note||'—'}</td><td>{actorName(p.createdBy)}<small>{new Date(p.createdAt).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})}</small></td></tr>)}</tbody></table>{store.payments.length===0&&<Empty label="Платежей пока нет"/>}</div></section>}
 </main>
 {detailId&&store.orders.find(o=>o.id===detailId)&&(()=>{const o=store.orders.find(o=>o.id===detailId)!;const c=store.clients.find(c=>c.id===o.clientId);const received=paidFor(o.id);return <Modal title={'Заказ · '+o.id.slice(0,8)} close={()=>setDetailId(null)}><div className="detailGrid"><div className="detailItem"><span>Статус</span><select value={o.status} disabled={!can('orders.update_status')} onChange={e=>void setStatus(o.id,e.target.value as Order['status'])}>{Object.entries(statLabel).filter(([v])=>v===o.status||(v!=='cancelled'||can('orders.cancel'))&&(v!=='done'||can('orders.complete'))).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div><div className="detailItem"><span>Клиент</span><strong>{c?.name||'Клиент не найден'}</strong></div><div className="detailItem"><span>Телефон</span><strong>{c?.phone||'Не указан'}</strong>{c?.phone&&<a href={'tel:'+c.phone.replace(/[^+0-9]/g,'')}>Позвонить</a>}</div><div className="detailItem"><span>Программа</span><strong>{o.program}</strong></div><div className="detailItem"><span>Дата и время</span><strong>{o.date} · {o.start}–{bEnd(o)}</strong></div><div className="detailItem"><span>Место</span><strong>{o.location||'Не указано'}</strong></div><div className="detailItem"><span>Команда</span><strong>{teamName(o.teamId)||'Не назначена'}</strong></div><div className="detailItem"><span>Персонажи</span><strong>{characterNames(o)||'Не назначены'}</strong></div><div className="detailItem"><span>Стоимость</span><strong>{money(o.price)}</strong></div><div className="detailItem"><span>Оплачено</span><strong>{money(received)}</strong></div><div className="detailItem"><span>Остаток</span><strong>{money(o.price-received)}</strong></div></div><div className="detailItem"><span>Расходы</span><strong>{money(expenseFor(o.id))}</strong></div><div className="detailItem"><span>Маржа заказа (до постоянных затрат)</span><strong>{money(o.price-expenseFor(o.id))}</strong></div><div className="detailActions"><button className="ghost" onClick={()=>openOrderCard(o.id)}>Открыть полную карточку <ArrowRight size={15}/></button><button className="primary" disabled={!can('finance.record_payment')} onClick={()=>{setPayment({...payment,kind:'payment',orderId:o.id,date:todayUz()});setDetailId(null);setTab('payments');setPaymentForm(true)}}>Перейти к оплате</button><button className="ghost" disabled={!can('finance.create_expense')} onClick={()=>{setExpense({...expense,orderId:o.id});setEditingExpenseId(null);setDetailId(null);setTab('expenses');setExpenseForm(true)}}>Добавить расход</button><button className="ghost" onClick={()=>setDetailId(null)}>Закрыть</button></div><h4>Расходы заказа</h4>{store.expenses.filter(x=>x.orderId===o.id).map(x=><p className="detailPayment" key={x.id}>{x.date} · {expenseLabels[x.category]} · {money(x.amount)} · {x.note}{x.isVoided?' (отменён)':''} · {actorName(x.createdBy)}</p>)}<h4>История платежей</h4>{store.payments.filter(p=>p.orderId===o.id).map(p=><p className="detailPayment" key={p.id}>{p.date} · {p.kind==='refund'?'Возврат':'Оплата'} · {money(p.amount)} · {p.note}</p>)}{!store.payments.some(p=>p.orderId===o.id)&&<p className="muted">Платежей ещё нет</p>}</Modal>})()}
 {clientForm&&<Modal title="Новый клиент" close={()=>setClientForm(false)}><form onSubmit={addClient} className="form"><Field label="Имя клиента"><input required value={client.name} onChange={e=>setClient({...client,name:e.target.value})} placeholder="Имя или организация"/></Field><Field label="Телефон"><input required value={client.phone} onChange={e=>setClient({...client,phone:e.target.value})} placeholder="+998 ..."/></Field><Field label="Источник"><select value={client.source} onChange={e=>setClient({...client,source:e.target.value})}>{['Instagram','Телефон','Рекомендация','WhatsApp','Другое'].map(x=><option key={x}>{x}</option>)}</select></Field><button className="primary" disabled={busy} type="submit">{busy?'Сохраняем…':'Сохранить клиента'}</button></form></Modal>}
 {orderForm&&<Modal title="Новое бронирование" close={()=>{setOrderForm(false);setAlert('')}}><form onSubmit={addOrder} className="form"><div className="clientChoice"><span className="choiceTitle">Клиент</span><div className="switchClient"><button type="button" className={orderClientMode==='existing'?'switchActive':''} onClick={()=>setOrderClientMode('existing')}>Выбрать существующего</button><button type="button" className={orderClientMode==='new'?'switchActive':''} onClick={()=>setOrderClientMode('new')}><Plus size={15}/> Новый клиент</button></div></div>
 {orderClientMode==='existing'?<Field label="Клиент из базы"><select required value={order.clientId} onChange={e=>setOrder({...order,clientId:e.target.value})}><option value="">Выберите клиента</option>{store.clients.map(c=><option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}</select></Field>:<div className="inlineClient"><Field label="Имя клиента / организация"><input required autoFocus value={client.name} onChange={e=>setClient({...client,name:e.target.value})} placeholder="Например: Малика"/></Field><Field label="Телефон"><input required type="tel" value={client.phone} onChange={e=>setClient({...client,phone:e.target.value})} placeholder="+998 90 123 45 67"/></Field><Field label="Источник заявки"><select value={client.source} onChange={e=>setClient({...client,source:e.target.value})}>{['Instagram','Телефон','Рекомендация','WhatsApp','Другое'].map(x=><option key={x}>{x}</option>)}</select></Field><p className="hint">Клиент будет добавлен в базу автоматически при сохранении заказа.</p></div>}<Field label="Программа"><select value={order.program} onChange={e=>setOrder({...order,program:e.target.value})}>{['День рождения','Экспресс-поздравление','Праздник PLUS','Большое шоу','Новогодняя программа','Корпоратив'].map(x=><option key={x}>{x}</option>)}</select></Field><div className="two"><Field label="Дата"><input required type="date" value={order.date} onChange={e=>setOrder({...order,date:e.target.value})}/></Field><Field label="Начало"><input type="time" required value={order.start} onChange={e=>setOrder({...order,start:e.target.value})}/></Field></div><div className="two"><Field label="Длительность, мин"><input required type="number" min="15" max="480" value={order.duration} onChange={e=>setOrder({...order,duration:e.target.value})}/></Field><Field label="Стоимость, сум"><input required type="number" min="1" value={order.price} onChange={e=>setOrder({...order,price:e.target.value})}/></Field></div><Field label="Место проведения *"><input required maxLength={300} placeholder="Адрес или ориентир проведения праздника" value={order.location} onChange={e=>setOrder({...order,location:e.target.value})}/></Field><Field label="Команда"><select value={selectedTeamId} onChange={e=>setSelectedTeamId(e.target.value)}><option value="">Без команды</option>{store.teams.filter(t=>t.active).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field><div className="characterPick"><span>Персонажи (можно выбрать нескольких)</span>{store.characters.filter(c=>c.active).map(c=><label key={c.id}><input type="checkbox" checked={selectedCharacterIds.includes(c.id)} onChange={e=>setSelectedCharacterIds(a=>e.target.checked?[...a,c.id]:a.filter(id=>id!==c.id))}/>{c.name}</label>)}{store.characters.filter(c=>c.active).length===0&&<small>Сначала добавьте персонажей в раздел «Персонажи».</small>}</div><p className="hint">Можно проводить параллельные мероприятия, если команда и выбранные персонажи свободны. Проверка выполняется на сервере.</p><button className="primary" disabled={busy} type="submit">{busy?'Сохраняем…':'Создать заказ'}</button></form></Modal>}
 {characterForm&&<Modal title={editingCharacterId?'Редактировать персонажа':'Добавить персонажа'} close={()=>{if(!busy)setCharacterForm(false)}}><form className="form" onSubmit={saveCharacter}>
 <Field label="Имя персонажа"><input required maxLength={100} value={characterDraft.name} onChange={e=>setCharacterDraft({...characterDraft,name:e.target.value})} placeholder="Например: Белый Мишка"/></Field>
 <Field label="Категория"><input required list="character-categories" maxLength={80} value={characterDraft.category} onChange={e=>setCharacterDraft({...characterDraft,category:e.target.value})}/><datalist id="character-categories">{characterCategories.map(x=><option value={x} key={x}/>)}</datalist></Field>
 <Field label="Описание / состояние костюма"><textarea maxLength={2000} rows={3} value={characterDraft.notes} onChange={e=>setCharacterDraft({...characterDraft,notes:e.target.value})} placeholder="Размер костюма, реквизит, примечания для менеджера"/></Field>
 <div className="characterPhotoEditor"><div className="characterPhotoEditorImage"><CharacterThumb src={characterRemovePhoto?null:(characterFilePreview||editedCharacter?.imageUrl||null)} name={characterDraft.name||'Новый персонаж'}/></div>
 <div className="characterPhotoEditorControls"><Field label="Фотография (JPG, PNG или WebP, до 8 МБ)"><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{selectCharacterPhoto(e.target.files?.[0]||null);e.currentTarget.value=''}}/></Field>
 <p className="hint">Для нового фото используем оригинальный файл; оно станет видно в Mini App после публикации.</p>
 {editedCharacter?.imageUrl&&!characterFile&&<button type="button" className="ghost" onClick={()=>setCharacterRemovePhoto(v=>!v)}>{characterRemovePhoto?'Отменить удаление фото':'Убрать фото из карточки'}</button>}
 {characterFile&&<button type="button" className="ghost" onClick={()=>setCharacterFile(null)}>Отменить новое фото</button>}</div></div>
 <div className="characterEditFlags"><label><input type="checkbox" checked={characterDraft.active} onChange={e=>setCharacterDraft({...characterDraft,active:e.target.checked,showInApp:e.target.checked?characterDraft.showInApp:false})}/> Активный персонаж</label><label><input type="checkbox" checked={characterDraft.premium} onChange={e=>setCharacterDraft({...characterDraft,premium:e.target.checked})}/> Премиальный костюм</label><label><input type="checkbox" checked={characterDraft.showInApp} onChange={e=>setCharacterDraft({...characterDraft,showInApp:e.target.checked})}/> Показывать в Mini App</label></div>
 <p className="hint">Публикуются только активные персонажи с фотографией. Удаление фото не удаляет сам файл из Storage. Заказы и календари сохраняются.</p>
 <button className="primary" type="submit" disabled={busy}>{busy?'Сохраняем…':editingCharacterId?'Сохранить изменения':'Добавить персонажа'}</button>
 </form></Modal>}
 {teamForm&&<Modal title="Добавить команду" close={()=>setTeamForm(false)}><form className="form" onSubmit={e=>{e.preventDefault();void addResource('teams',teamDraft.name,teamDraft.notes)}}><Field label="Название команды"><input required value={teamDraft.name} onChange={e=>setTeamDraft({...teamDraft,name:e.target.value})} placeholder="Например: Команда 1"/></Field><Field label="Состав / заметки"><input value={teamDraft.notes} onChange={e=>setTeamDraft({...teamDraft,notes:e.target.value})} placeholder="Участники, транспорт"/></Field><button className="primary" disabled={busy}>Сохранить команду</button></form></Modal>}
 {expenseForm&&<Modal title={editingExpenseId?'Изменить расход':'Новый расход'} close={()=>{setExpenseForm(false);setEditingExpenseId(null)}}><form className="form" onSubmit={saveExpense}><Field label="Категория расхода"><select value={expense.category} onChange={e=>{const category=e.target.value as Expense['category'];setExpense({...expense,category,orderId:category==='dima_salary'?'':expense.orderId})}}>{(Object.keys(expenseLabels) as Expense['category'][]).filter(k=>k!=='dima_salary'||isOwner||expense.category==='dima_salary').map(k=><option key={k} value={k}>{expenseLabels[k]}</option>)}</select></Field>{expense.category==='dima_salary'?<p className="hint">Зарплата Димы учитывается в общих расходах и не привязывается к заказу. Укажите месяц выплаты в примечании.</p>:<Field label="Заказ / клиент / место"><select required value={expense.orderId} onChange={e=>setExpense({...expense,orderId:e.target.value})}><option value="">Выберите заказ</option>{store.orders.map(o=><option key={o.id} value={o.id}>{nameOf(o.clientId)} — {o.location||'Без адреса'} · {o.date}</option>)}</select></Field>}<div className="two"><Field label="Сумма, сум"><input type="number" required min="1" step="1" value={expense.amount} onChange={e=>setExpense({...expense,amount:e.target.value})}/></Field><Field label="Дата расхода"><input required type="date" value={expense.date} onChange={e=>setExpense({...expense,date:e.target.value})}/></Field></div><Field label="Примечание (что купили / кому выплатили)"><textarea rows={3} maxLength={2000} value={expense.note} onChange={e=>setExpense({...expense,note:e.target.value})} placeholder="Например: транспорт до ресторана, такси, чек №..."/></Field><p className="hint">Имя текущего сотрудника, время и изменение суммы фиксируются сервером в журнале.</p><button className="primary" disabled={busy}>{busy?'Сохраняем…':editingExpenseId?'Сохранить изменения':'Сохранить расход'}</button></form></Modal>}
 {paymentForm&&<Modal title="Записать платёж" close={()=>setPaymentForm(false)}><form onSubmit={addPayment} className="form"><Field label="Мероприятие — клиент и место"><select required value={payment.orderId} onChange={e=>setPayment({...payment,orderId:e.target.value})}><option value="">Выберите заказ</option>{store.orders.map(o=><option key={o.id} value={o.id}>{nameOf(o.clientId)} — {o.location||'Место не указано'} · {o.date} ({o.id})</option>)}</select></Field><div className="two"><Field label="Сумма, сум"><input required min="1" type="number" value={payment.amount} onChange={e=>setPayment({...payment,amount:e.target.value})}/></Field><Field label="Дата"><input required type="date" value={payment.date} onChange={e=>setPayment({...payment,date:e.target.value})}/></Field></div><Field label="Тип"><select value={payment.kind} onChange={e=>setPayment({...payment,kind:e.target.value as 'payment'|'refund'})}><option value="payment">Оплата</option>{can('finance.record_refund')&&<option value="refund">Возврат</option>}</select></Field><Field label="Примечание"><input value={payment.note} onChange={e=>setPayment({...payment,note:e.target.value})} placeholder="Предоплата / остаток"/></Field><button className="primary" disabled={busy}>{busy?'Сохраняем…':'Записать операцию'}</button></form></Modal>}
 </div>
}
function CharacterThumb({src,name}:{src:string|null;name:string}){
 const [broken,setBroken]=useState(false);
 useEffect(()=>setBroken(false),[src]);
 const valid=Boolean(src&&/^https:\/\//i.test(src));
 return <div className="characterThumb">
  {valid&&!broken?<img src={src!} alt={name} loading="lazy" onError={()=>setBroken(true)}/>:<div className="characterNoPhoto" aria-label="Фото не загружено"><span>🎭</span><small>Фото не загружено</small></div>}
 </div>;
}
function Kpi({label,value,icon}:{label:string;value:string;icon?:React.ReactNode}){return <div className="kpi"><span className="kpiTop">{label}{icon}</span><strong>{value}</strong></div>}
function Field({label,children}:{label:string;children:React.ReactNode}){return <label className="field"><span>{label}</span>{children}</label>}
function Modal({title,children,close}:{title:string;children:React.ReactNode;close:()=>void}){return <div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><div className="modal"><div className="modalhead"><h3>{title}</h3><button onClick={close} aria-label="Закрыть">×</button></div>{children}</div></div>}
function Empty({label}:{label:string}){return <div className="emptymsg"><CheckCircle2 size={24}/><span>{label}</span></div>}

type FinancePeriod = 'month'|'all';
type FinanceSlice = {key:string;label:string;amount:number;color:string};

const financeCategoryColors:Record<Expense['category'],string>={
 animators:'#DF2D94',props:'#16A4B7',transport:'#F3A83F',other:'#8254D5',dima_salary:'#F06C53'
};
const shortMoney=(amount:number)=>new Intl.NumberFormat('ru-RU',{notation:'compact',maximumFractionDigits:1}).format(amount)+' сум';

function FinanceDonut({title,subtitle,slices}:{
 title:string;subtitle:string;slices:FinanceSlice[]
}){
 const total=slices.reduce((sum,slice)=>sum+slice.amount,0);
 const nonzero=slices.filter(slice=>slice.amount>0);
 let percent=0;
 const ranges=nonzero.map((slice,i)=>{
  const start=percent;
  percent=i===nonzero.length-1?100:percent+(slice.amount/total)*100;
  return slice.color+' '+start.toFixed(3)+'% '+percent.toFixed(3)+'%';
 });
 const background=total>0?'conic-gradient('+ranges.join(', ')+')':'#e9eaf0';
 return <article className="financeChartCard">
  <div className="financeChartTitle"><h4>{title}</h4><p>{subtitle}</p></div>
  <div className="financeChartBody">
   <div className="financeDonut" style={{background}} role="img"
    aria-label={title+': '+(nonzero.length?nonzero.map(s=>s.label+' '+money(s.amount)).join(', '):'расходов нет')}>
    <div className="financeDonutCenter"><span>Всего расходов</span><strong>{shortMoney(total)}</strong></div>
   </div>
   <div className="financeLegend">
    {slices.length===0&&<span className="financeEmptyLegend">Нет расходов за выбранный период</span>}
    {slices.map(slice=><div className="financeLegendRow" key={slice.key}>
     <div className="financeLegendInfo"><span className="financeLegendSwatch" style={{backgroundColor:slice.color}}/>
      <span className="financeLegendName" title={slice.label}>{slice.label}</span>
      <strong>{total>0?(100*slice.amount/total).toFixed(1).replace('.',','):'0'}%</strong>
     </div>
     <div className="financeLegendLine"><span style={{background:slice.color,width:(total>0?100*slice.amount/total:0)+'%'}}/></div>
     <span className="financeLegendAmount">{money(slice.amount)}</span>
    </div>)}
   </div>
  </div>
 </article>;
}

function FinanceDashboard({expenses,payments,orders,clients,canViewExpenses,canViewPayments,categoryFilter,onCategoryFilterChange,onOpenExpenses}:{
 expenses:Expense[];payments:Payment[];orders:Order[];clients:Client[];
 canViewExpenses:boolean;canViewPayments:boolean;categoryFilter:ExpenseCategoryFilter;
 onCategoryFilterChange:(category:ExpenseCategoryFilter)=>void;onOpenExpenses:()=>void
}){
 if(!canViewExpenses&&!canViewPayments)return null;

 // All calendar boundaries are calculated in Uzbekistan time, not in the browser's timezone.
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const firstDayOfMonth=today.slice(0,7)+'-01';
 const monthName=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Tashkent',month:'long',year:'numeric'}).format(new Date());
 const categoryNames:Record<Expense['category'],string>={
  animators:'Аниматоры',props:'Реквизит',transport:'Транспорт',other:'Другие расходы',dima_salary:'Зарплата Димы'
 };
 const orderNames=new Map(orders.map(order=>{
  const client=clients.find(c=>c.id===order.clientId);
  return [order.id,(client?.name||order.program)+' · '+order.date] as const;
 }));
 const orderColors=['#8254D5','#D82F96','#16A4B7','#F3A83F','#9BA6BD'];
 const periods:FinancePeriod[]=['month','all'];

 return <section className="panel financeDashboard" aria-label="Финансовый дашборд">
  <div className="financeDashboardHeader">
   <div><span className="financeEyebrow">DOUBLE BUBBLE SHOW · ФИНАНСЫ</span>
    <h3>Финансовый дашборд</h3>
    <p>Два отдельных отчёта: за текущий календарный месяц и за всё время. Периоды не смешиваются.</p>
   </div>
   {canViewExpenses&&<label className="financeExpenseFilter"><span>Тип расходов</span>
    <select value={categoryFilter} aria-label="Тип расходов для обеих финансовых диаграмм"
     onChange={e=>onCategoryFilterChange(e.target.value as ExpenseCategoryFilter)}>
     <option value="all">Все категории</option>
     {(Object.keys(categoryNames) as Expense['category'][]).map(key=><option key={key} value={key}>{categoryNames[key]}</option>)}
    </select>
   </label>}
  </div>
  <div className="financePeriodSections">
   {periods.map(period=>{
    const isMonth=period==='month';
    const inPeriod=(date:string)=>!isMonth||(date>=firstDayOfMonth&&date<=today);
    const periodExpenses=canViewExpenses?expenses.filter(e=>!e.isVoided&&inPeriod(e.date)):[];
    const chartExpenses=categoryFilter==='all'?periodExpenses:periodExpenses.filter(e=>e.category===categoryFilter);
    const chartExpensesSum=chartExpenses.reduce((sum,e)=>sum+e.amount,0);
    const periodPayments=canViewPayments?payments.filter(p=>inPeriod(p.date)):[];
    const expenseSum=periodExpenses.reduce((sum,e)=>sum+e.amount,0);
    const receipts=periodPayments.reduce((sum,p)=>sum+(p.kind==='refund'?-p.amount:p.amount),0);
    const result=receipts-expenseSum;
    const categories:FinanceSlice[]=(Object.keys(categoryNames) as Expense['category'][])
     .map(key=>({key,label:categoryNames[key],color:financeCategoryColors[key],
      amount:chartExpenses.filter(e=>e.category===key).reduce((sum,e)=>sum+e.amount,0)}))
     .filter(slice=>slice.amount>0)
     .sort((a,b)=>b.amount-a.amount);
    const totalsByOrder=new Map<string,number>();
    for(const exp of chartExpenses){
     if(exp.orderId)totalsByOrder.set(exp.orderId,(totalsByOrder.get(exp.orderId)||0)+exp.amount);
    }
    const topOrders=[...totalsByOrder].sort((a,b)=>b[1]-a[1]);
    const orderSlices:FinanceSlice[]=topOrders.slice(0,4).map(([id,amount],i)=>({
     key:id,label:orderNames.get(id)||'Заказ '+id.slice(0,8),amount,color:orderColors[i]
    }));
    const others=topOrders.slice(4).reduce((sum,[,amount])=>sum+amount,0);
    if(others>0)orderSlices.push({key:'other-orders',label:'Остальные заказы',amount:others,color:orderColors[4]});
    const generalExpenses=chartExpenses.filter(e=>!e.orderId).reduce((sum,e)=>sum+e.amount,0);
    if(generalExpenses>0)orderSlices.push({key:'general-expenses',label:'Общие расходы · зарплата',amount:generalExpenses,color:'#F06C53'});

    return <section className={'financePeriodSection '+(isMonth?'financePeriodMonth':'financePeriodLifetime')}
     key={period} aria-label={isMonth?'Финансы за текущий месяц':'Финансы за всё время'}>
     <div className="financePeriodHeading">
      <div className="financePeriodIdentity">
       <span className="financePeriodIndex">{isMonth?'01':'02'}</span>
       <div><h4>{isMonth?'Этот месяц':'За всё время'}</h4>
        <p>{isMonth?monthName+' · '+firstDayOfMonth+' — '+today:'Все зарегистрированные оплаты и действующие расходы'}</p>
       </div>
      </div>
      <span className="financePeriodTag">{isMonth?'Текущий период':'Вся история'}</span>
     </div>

     <div className="financeSummaryGrid">
      {canViewPayments&&<div className="financeSummaryCard"><span>Получено оплат</span>
       <strong>{money(receipts)}</strong><small>За вычетом возвратов · {periodPayments.length} операций</small></div>}
      {canViewExpenses&&<div className="financeSummaryCard"><span>Потрачено</span>
       <strong>{money(expenseSum)}</strong><small>{periodExpenses.length} действующих расходов</small></div>}
      {canViewPayments&&canViewExpenses&&<div className="financeSummaryCard financeSummaryResult">
       <span>Денежный результат</span><strong className={result<0?'financeNegative':'financePositive'}>{money(result)}</strong>
       <small>Поступления минус расходы</small></div>}
      {canViewPayments&&canViewExpenses&&<div className="financeSummaryCard">
       <span>Доля расходов от поступлений</span>
       <strong>{receipts>0?(100*expenseSum/receipts).toFixed(1).replace('.',',')+'%':'—'}</strong>
       <small>{receipts>0?'Расходы относительно поступлений':'Нет положительных поступлений'}</small></div>}
     </div>

     {canViewExpenses&&<>
      {categoryFilter!=='all'&&<div className="financeFilterNotice">
       <span>Показан тип: <strong>{categoryNames[categoryFilter]}</strong></span>
       <span>{chartExpenses.length} расходов · <strong>{money(chartExpensesSum)}</strong> из общих {money(expenseSum)}</span>
      </div>}
      <div className="financeChartsGrid">
       <FinanceDonut title="Куда уходят деньги" subtitle={categoryFilter==='all'?'Распределение расходов по категориям':'Выбранная категория расходов'} slices={categories}/>
       <FinanceDonut title="Расходы по мероприятиям" subtitle="Четыре крупнейших заказа, остальные и зарплата" slices={orderSlices}/>
      </div>
     </>}
    </section>;
   })}
  </div>
  <div className="financeDashboardFooter">
   <p>Фильтр типов влияет на круговые диаграммы и таблицу расходов; общие финансовые показатели остаются неизменными. Отменённые расходы исключены. Месячный отчёт — с 1-го числа по сегодня (время Ташкента).
    {canViewPayments&&canViewExpenses?' Денежный результат — это поступления минус расходы, не бухгалтерская прибыль.':''}</p>
   {canViewExpenses&&<button className="ghost" type="button" onClick={onOpenExpenses}>Все расходы <ArrowRight size={15}/></button>}
  </div>
 </section>;
}

type OrderTableProps = {
 orders: Order[];
 nameOf: (clientId: string) => string;
 paidFor: (orderId: string) => number;
 executionDone: (orderId: string) => boolean;
 setStatus: (id: string, status: Order['status']) => void;
 openDetail: (id: string) => void;
 canChangeStatus: boolean;
 canCancel: boolean;
 canComplete: boolean;
};

const orderListStatusLabels = {
 lead: statLabel.lead, pending: statLabel.pending, partial: 'Ожидает доплаты',
 paid: 'Оплачен · в работе', confirmed: statLabel.confirmed,
 closing: 'Ожидает закрытия', done: statLabel.done, cancelled: statLabel.cancelled
};

function orderListStatus(order: Order, paid: number, performed: boolean): keyof typeof orderListStatusLabels {
 if (order.status !== 'pending' && order.status !== 'confirmed') return order.status;
 if (paid >= order.price && performed) return 'closing';
 if (order.status === 'confirmed') return 'confirmed';
 if (paid >= order.price) return 'paid';
 return paid > 0 ? 'partial' : 'pending';
}

const orderSortLabels = {
 dateAsc: 'Дата · сначала ранние', dateDesc: 'Дата · сначала поздние',
 clientAsc: 'Клиент · А–Я', clientDesc: 'Клиент · Я–А',
 priceDesc: 'Цена · по убыванию', priceAsc: 'Цена · по возрастанию',
 paidDesc: 'Оплачено · по убыванию', paidAsc: 'Оплачено · по возрастанию'
};
const orderNameCollator = new Intl.Collator('ru', {numeric: true, sensitivity: 'base'});

function OrdersList({search, setSearch, ...table}: OrderTableProps & {search: string; setSearch: (value: string) => void}) {
 const [status, setStatus] = useState<keyof typeof orderListStatusLabels | 'all'>('all');
 const [from, setFrom] = useState('');
 const [to, setTo] = useState('');
 const [sort, setSort] = useState<keyof typeof orderSortLabels>('dateAsc');
 const query = search.trim().toLocaleLowerCase('ru');
 const invalidRange = Boolean(from && to && from > to);
 const filtered = Boolean(query || status !== 'all' || from || to);
 const entries = table.orders
  .filter(order => (!from || order.date >= from) && (!to || order.date <= to))
  .map(order => ({order, client: table.nameOf(order.clientId), paid: table.paidFor(order.id)}))
  .filter(({order, client, paid}) =>
   (!query || [order.id, client, order.program].join(' ').toLocaleLowerCase('ru').includes(query)) &&
   (status === 'all' || orderListStatus(order, paid, table.executionDone(order.id)) === status)
  );
 entries.sort((a, b) => {
  const byDate = a.order.date.localeCompare(b.order.date) || a.order.start.localeCompare(b.order.start);
  let primary = byDate;
  switch (sort) {
   case 'dateDesc': primary = -byDate; break;
   case 'clientAsc': primary = orderNameCollator.compare(a.client, b.client); break;
   case 'clientDesc': primary = orderNameCollator.compare(b.client, a.client); break;
   case 'priceAsc': primary = a.order.price - b.order.price; break;
   case 'priceDesc': primary = b.order.price - a.order.price; break;
   case 'paidAsc': primary = a.paid - b.paid; break;
   case 'paidDesc': primary = b.paid - a.paid; break;
  }
  return primary || byDate || a.order.id.localeCompare(b.order.id);
 });

 function reset() {
  setSearch(''); setStatus('all'); setFrom(''); setTo(''); setSort('dateAsc');
 }

 return <>
  <div className="ordersToolbar" role="group" aria-label="Поиск, фильтры и сортировка заказов">
   <div className="search"><Search size={16} aria-hidden="true"/>
    <input aria-label="Поиск заказов" placeholder="Поиск по клиенту, программе, номеру" value={search} onChange={e=>setSearch(e.target.value)}/>
   </div>
   <label>Статус<select aria-label="Статус" value={status} onChange={e=>setStatus(e.target.value as typeof status)}>
    <option value="all">Все статусы</option>
    {Object.entries(orderListStatusLabels).map(([key, label])=><option key={key} value={key}>{label}</option>)}
   </select></label>
   <label>Дата с<input type="date" value={from} max={to||undefined} aria-invalid={invalidRange} onChange={e=>setFrom(e.target.value)}/></label>
   <label>Дата по<input type="date" value={to} min={from||undefined} aria-invalid={invalidRange} onChange={e=>setTo(e.target.value)}/></label>
   <label>Сортировка<select aria-label="Сортировка" value={sort} onChange={e=>setSort(e.target.value as typeof sort)}>
    {Object.entries(orderSortLabels).map(([key, label])=><option key={key} value={key}>{label}</option>)}
   </select></label>
   <button type="button" className="ghost" onClick={reset} disabled={!filtered && sort==='dateAsc'}>Сбросить</button>
  </div>
  {invalidRange ? <p className="ordersFilterMessage" role="alert">Конечная дата должна быть не раньше начальной.</p> :
   <OrderTable {...table} orders={entries.map(entry=>entry.order)} emptyLabel={filtered ? 'По заданным условиям заказов нет' : undefined}/>}
 </>;
}

function OrderTable({orders,nameOf,paidFor,executionDone,setStatus,openDetail,canChangeStatus,canCancel,canComplete,emptyLabel='Пока нет заказов — создайте первый'}: OrderTableProps & {emptyLabel?: string}){
 return <div className="tablewrap">
  <table className="ordersTable">
   <thead><tr>
    <th scope="col">Дата и время</th>
    <th scope="col" className="ordersClient">Клиент</th>
    <th scope="col" className="ordersProgram">Программа</th>
    <th scope="col" className="ordersPlace">Место</th>
    <th scope="col" className="ordersAmount">Цена</th>
    <th scope="col" className="ordersAmount">Оплачено</th>
    <th scope="col">Статус</th>
   </tr></thead>
   <tbody>{orders.map(o=>{
    const client=nameOf(o.clientId);
    return <tr key={o.id}>
     <td><strong>{o.date}</strong> {o.start} <span className="ordersDuration">· {o.duration} мин</span></td>
     <td className="ordersClip">
      <button type="button" className="orderLink" title={client+' · '+o.id}
       aria-label={'Открыть заказ '+client+' · '+o.id} onClick={()=>openDetail(o.id)}>{client}</button>
     </td>
     <td className="ordersClip" title={o.program}>{o.program}</td>
     <td className="ordersClip" title={o.location||'Место не указано'}>{o.location||'—'}</td>
     <td className="ordersAmount">{money(o.price)}</td>
     <td className="ordersAmount">{money(paidFor(o.id))}</td>
     <td><select className="status" aria-label={'Статус заказа '+client} value={o.status} disabled={!canChangeStatus}
      onChange={e=>setStatus(o.id,e.target.value as Order['status'])}>
      {Object.entries(statLabel).filter(([k])=>k===o.status||(k!=='cancelled'||canCancel)&&(k!=='done'||canComplete)).map(([k,label])=><option key={k} value={k}>{k===o.status ? orderListStatusLabels[orderListStatus(o,paidFor(o.id),executionDone(o.id))] : label}</option>)}
     </select></td>
    </tr>;
   })}</tbody>
  </table>
  {orders.length===0&&<Empty label={emptyLabel}/>}
 </div>;
}
