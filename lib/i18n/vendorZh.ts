/**
 * Simplified Chinese for the vendor area — lib/i18n/vendorZh.ts
 * Keyed by the English text shown on screen (see lib/i18n/vendor.ts).
 * Machine-drafted by the developer: please have a native speaker review
 * before launch. Missing keys stay in English.
 */

export const VENDOR_ZH: Record<string, string> = {
  // navigation and chrome
  "Dashboard": "工作台", "Orders": "订单", "Products": "商品", "Returns": "退货", "Payments": "收款",
  "Support": "客服", "Marketplace": "商城", "Settings": "设置", "Vendor": "商家", "Log out": "退出登录",
  "Owner": "所有者", "Search orders, products": "搜索订单、商品", "Log out of Vendor Dashboard": "退出商家后台",
  "Vendor Account Session": "商家账户会话",

  // dashboard
  "Application in review.": "申请审核中。", "View application": "查看申请", "Get your store ready": "准备好您的店铺",
  "Set up store profile": "设置店铺资料", "Start selling": "开始销售", "Four steps to your first order.": "四步完成第一笔订单。",
  "Application approved": "申请已通过", "Add your bank account": "添加银行账户", "Start": "开始",
  "Create your first listing": "创建第一个商品", "Set delivery regions": "设置配送区域", "Your first listing": "您的第一个商品",
  "Create listing": "创建商品", "Create a listing": "创建商品", "Orders to fulfil": "待处理订单", "Live listings": "在售商品", "Next payout": "下次付款",
  "View all": "查看全部", "No orders to fulfil": "暂无待处理订单", "New customer orders will appear here automatically.": "新订单会自动显示在这里。",
  "Needs attention": "需要处理", "All caught up": "全部处理完毕", "No items require your attention right now.": "目前没有需要处理的事项。",
  "Net earnings": "净收入", "Last 6 months": "近 6 个月", "after {n}% commission": "扣除 {n}% 佣金后",
  "No earnings recorded yet": "暂无收入记录", "Monthly breakdown will appear once your orders are fulfilled": "订单完成后将显示每月明细",
  "Listings": "商品", "Manage": "管理",

  // orders
  "Overdue orders are pinned to the top.": "逾期订单置顶显示。", "Refresh orders from server": "刷新订单",
  "Order": "订单", "Placed": "下单时间", "Value": "金额", "Due date": "截止日期", "Status": "状态",
  "Export packing list": "导出装箱单", "Can't complete": "无法完成", "Delete": "删除", "Clear": "清除", "Due": "截止",
  "Nothing in this view. Switch to All to see every order.": "此视图中没有订单。切换到“全部”查看所有订单。",
  "Order details": "订单详情", "No orders yet": "暂无订单", "Orders appear here once a shopper buys one of your live listings.": "买家购买您的在售商品后，订单会显示在这里。",
  "To fulfil": "待处理", "Shipped": "已发货", "Delivered": "已送达", "All": "全部",
  "Paid": "已付款", "Materials": "备料", "In production": "生产中", "Quality check": "质检", "Ready to ship": "待发货",
  "Ready for handover": "待交接", "Handed over to Nooi": "已交给 Nooi", "Processing": "处理中", "Returned to sender": "已退回",
  "Start processing": "开始处理", "Mark in production": "标记为生产中", "Send to quality check": "送去质检",
  "Mark ready to ship": "标记为待发货", "Mark ready for handover": "标记为待交接", "Add tracking and ship": "填写运单号并发货",
  "Dispatching…": "发货中…",
  "Shopper changed the delivery address": "买家已修改收货地址", "before processing, so it updated automatically.": "（处理前修改，已自动更新）。",
  "Shopper asked to change the address": "买家申请修改地址", "Price changed after this order": "下单后价格有变动",
  "The order keeps the checkout price. Your payout uses the paid amount.": "订单保持下单时的价格，您的货款按实付金额结算。",
  "Carrier returned this parcel to you": "承运商已将包裹退回给您", "Reship to confirmed address": "按确认地址重新发货",
  "Request cancellation": "申请取消", "Items": "商品明细", "Total": "合计",
  "What you are paid for this line, at the rate fixed when the order was placed": "按下单时锁定的汇率，这一行您将收到的金额",
  "Drawings & details for the factory": "工厂图纸和明细", "Carrier:": "承运商：", "Tracking:": "运单号：",
  "Dispatch & Carrier Tracking": "发货和物流跟踪", "Select carrier": "选择承运商", "Carrier tracking number": "运单号",
  "Quality check failed — back to production": "质检未通过——退回生产",
  "Waiting for the carrier to confirm delivery. If they send no update, the shopper sees the last known status with its time.": "等待承运商确认送达。如无更新，买家会看到最后的状态和时间。",
  "Send request": "发送申请", "Keep order": "保留订单",
  "Packing list for the floor": "车间装箱单", "Custom dimensions · one line each": "定制尺寸 · 每行一件",
  "Missing material data — flagged in the export, not left blank": "缺少材料信息——已在导出中标出，不会留空",
  "Exported packing-list.csv": "已导出 packing-list.csv", "Close": "关闭", "Print PDF": "打印 PDF", "Download CSV": "下载 CSV",

  // factory progress
  "Ready date": "完工日期", "When the piece will be finished. The customer is told each time it changes.": "预计完工的日期。每次修改都会通知买家。",
  "Photos of the piece being made and before packing. Nooi checks them before collecting it.": "上传生产过程和包装前的照片。Nooi 会在提货前查看。",
  "Nooi ships it on to the customer. Your part of this order is done.": "Nooi 会将货物运给买家，您在此订单中的工作已完成。",
  "Hand over to Nooi": "交给 Nooi",
  "Record when Nooi or its forwarder collected the goods. No tracking number needed: Nooi ships it to Saudi Arabia.": "记录 Nooi 或其货代提货的时间。无需运单号：由 Nooi 运往沙特阿拉伯。",
  "Packages": "件数", "e.g. Foshan, forwarder's warehouse": "例如：佛山，货代仓库", "Received by": "接收人", "Receipt / reference no.": "收据 / 参考编号",
  "Save": "保存", "Add photos": "添加照片", "Uploading…": "上传中…", "Saving…": "保存中…", "Confirm handover to Nooi": "确认交给 Nooi",
  "Date": "日期", "Note (optional)": "备注（可选）", "Where (warehouse, port or forwarder)": "交接地点（仓库、港口或货代）",

  // products
  "Upload spreadsheet": "上传表格", "Search title or SKU": "搜索标题或 SKU", "All categories": "全部类目", "All types": "全部类型",
  "Made to order": "按单生产", "In stock": "现货", "Custom size": "定制尺寸", "Recently updated": "最近更新",
  "Listing": "商品", "Category": "类目", "Type": "类型", "Price · you get": "价格 · 您得到", "Lead time": "交货期", "Updated": "更新时间",
  "Product details": "商品详情", "Unlist from marketplace": "从商城下架", "Live": "在售", "Draft": "草稿",
  "Pending review": "待审核", "Changes requested": "需修改", "Deactivated": "已停用",
  "No images uploaded": "未上传图片", "Description": "描述", "Delete listing": "删除商品",
  "Price": "价格", "Stock": "库存", "Minimum order": "起订量",

  // new listing
  "New listing": "新建商品", "Title": "标题", "e.g. Oak coffee table, round": "例如：圆形橡木茶几", "Choose": "请选择",
  "Add variants": "添加规格", "Images & 3D": "图片和 3D", "Review & publish": "检查并发布",
  "Width": "宽", "Yes, these are millimetres": "是的，这是毫米", "The size is correct": "尺寸无误", "Depth": "深", "Height": "高",
  "Width is side to side, depth is front to back. Shoppers place your piece in their rooms at this exact size.": "宽为左右方向，深为前后方向。买家会按此尺寸把商品放进自己的房间。",
  "No returns on this listing.": "此商品不支持退货。",
  "Made-to-order items are built specifically for each shopper and cannot be returned unless faulty.": "按单生产的商品为买家专门制作，除非有质量问题，否则不可退货。",
  "Continue to variants": "继续填写规格", "Save as draft": "存为草稿",
  "Add a variant for each size, finish or colour a shopper can choose. Keep one if the product has no options.": "为买家可选的每种尺寸、饰面或颜色添加一个规格。如无可选项，保留一个即可。",
  "Remove": "删除", "Name": "名称", "e.g. Natural oak": "例如：原木色橡木", "SKUs only need to be unique within your store.": "SKU 只需在您的店铺内唯一。",
  "Back": "返回", "Continue to images": "继续上传图片", "Important Note: Upload photos from every angle": "重要：请上传各个角度的照片",
  "First image is the main thumbnail": "第一张图片为主图", "Upload failed": "上传失败", "Main image": "主图", "Side: not set": "角度：未设置",
  "+ Add photos": "+ 添加照片", "Interactive 3D": "交互式 3D", "Review": "检查", "Variants": "规格", "Images": "图片", "Size": "尺寸",
  "Made in": "产地", "Pricing": "计价方式", "Certificates": "证书", "3D Model": "3D 模型",
  "Nooi reviews new listings within 1 business day. Once approved, your piece goes on sale in the marketplace.": "Nooi 会在 1 个工作日内审核新商品。通过后即在商城开售。",
  "No returns policy applies.": "适用不退货政策。",
  "This listing will be marked as non-returnable. Shoppers will see this before and after purchase.": "此商品将标记为不可退货，买家在购买前后都会看到。",
  "Ready": "已完成", "Being made": "制作中", "Not yet": "尚无", "In queue": "排队中", "Paused": "已暂停", "Nooi makes a 3D model from your photos after approval": "审核通过后，Nooi 会根据您的照片制作 3D 模型", "Nooi is topping up its 3D credits; your model will continue automatically.": "Nooi 正在充值 3D 额度，您的模型会自动继续制作。", "3D": "3D", "Front": "正面", "Back side": "背面", "Left side": "左侧", "Right side": "右侧",

  // pricing and options
  "Priced": "计价", "Per piece": "按件", "Per set": "按套", "Per metre of width": "按宽度（每米）", "Per square metre": "按平方米",
  "Shopper gives width × height": "买家填写宽 × 高", "Shopper gives the area": "买家填写面积",
  "What one set contains": "一套包含", "e.g. Door leaf, frame, 3 hinges, lock and handle": "例如：门扇、门框、3 个合页、门锁和把手",
  "Options shoppers choose": "买家可选项",
  "Fabrics, legs, handles, colour codes, textures… The first choice in each group is the default.": "面料、桌腿、把手、色号、纹理……每组的第一个选项为默认项。",
  "Group name, e.g. Fabric": "组名，例如：面料", "Remove group": "删除该组", "Swatch photo": "色板照片",
  "Choice, e.g. Velvet green": "选项，例如：绿色天鹅绒", "Swatch colour": "色板颜色", "+ Add choice": "+ 添加选项",
  "Smallest width (cm)": "最小宽度（厘米）", "Largest width (cm)": "最大宽度（厘米）", "Smallest height (cm)": "最小高度（厘米）", "Largest height (cm)": "最大高度（厘米）",
  "Minimum area charged per piece (m², optional)": "每件最低计费面积（平方米，可选）",

  // order and shipping fields
  "Order and shipping": "订购与运输",
  "Shoppers see the minimum order and packing details. Nooi uses the packing and HS code to plan shipping and customs.": "买家可以看到起订量和包装信息。Nooi 根据包装和 HS 编码安排运输和报关。",
  "Minimum order quantity": "起订量", "HS code (optional)": "HS 编码（可选）", "Packages per piece": "每件包装数",
  "Carton length (cm)": "纸箱长（厘米）", "Carton width (cm)": "纸箱宽（厘米）", "Carton height (cm)": "纸箱高（厘米）",
  "Net weight (kg)": "净重（公斤）", "Gross weight (kg)": "毛重（公斤）",

  // factory fields and extras
  "For made-to-measure (optional)": "定制尺寸（可选）", "from": "从", "to": "至", "Size note": "尺寸说明",
  "Also show under": "同时显示在", "Pick every category shoppers might look in. The main category is always included.": "选择买家可能浏览的所有类目。主类目始终包含在内。",
  "Country of origin": "原产国", "Ships to": "配送至",
  "SASO, ISO, FSC, fire rating, origin certificate… Attach the PDF or a photo.": "SASO、ISO、FSC、防火等级、原产地证书……请附上 PDF 或照片。",
  "Name, e.g. SASO conformity": "名称，例如：SASO 符合性证书", "Expires": "到期日", "View file": "查看文件",
  "Patent / design no.": "专利 / 外观设计号", "Country": "国家",

  // returns
  "Shopper claims on your items. Returns are per item, not per order. Nooi decides each claim.": "买家对您商品的退货申请。退货按件计算，不按订单。每个申请由 Nooi 决定。",
  "Return shipping:": "退货运费：", "No claims on your items.": "您的商品暂无退货申请。", "Shopper:": "买家：", "Nooi:": "Nooi：", "Your side:": "您的意见：",
  "What happens on a return": "退货流程", "Open": "处理中", "Closed": "已结束", "Send your side to Nooi": "将您的意见发给 Nooi", "Sending…": "发送中…",

  // payments
  "Bank account for payouts": "收款银行账户", "No bank account yet. Add one in Settings → Payout account so Nooi can pay you.": "尚未添加银行账户。请在“设置 → 收款账户”中添加，以便 Nooi 付款。",
  "Loading payments…": "正在加载收款信息…", "Payouts": "付款记录", "No payouts yet.": "暂无付款记录。", "Reference": "参考号", "To": "收款至",
  "Amount": "金额", "Earnings": "收入", "No earnings yet": "暂无收入", "For": "项目", "Sale": "销售", "Commission": "佣金", "You get": "您得到",
  "Download statement (CSV)": "下载对账单（CSV）", "Change price": "修改价格", "Preparing…": "准备中…", "From": "从",

  // settings
  "Store profile": "店铺资料", "Legal documents": "法律文件", "Payout account": "收款账户", "Store name": "店铺名称",
  "Save changes": "保存更改", "✓ Changes saved": "✓ 已保存", "✓ Saved": "✓ 已保存", "Loading…": "加载中…", "Change": "修改",
  "Account holder": "账户持有人", "Account": "账户", "SWIFT/BIC": "SWIFT/BIC", "Bank": "银行", "Cancel": "取消", "Bank name": "银行名称", "City": "城市",
  "e.g. Bank of China": "例如：中国银行", "Branch name, street, city": "支行名称、街道、城市", "Account number": "账号", "8 or 11 characters": "8 或 11 位",
  "Request change": "申请修改", "Fulfilment type": "履约方式", "Changes go through Nooi because they affect open orders.": "修改需经 Nooi 处理，因为会影响进行中的订单。",
  "Send to Nooi": "发送给 Nooi", "Delivery regions": "配送区域", "e.g. Foshan": "例如：佛山", "Port": "港口", "Handover terms": "交货条款",
};
