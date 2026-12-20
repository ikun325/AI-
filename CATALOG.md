# Nuvia 食品条码库

库内按校验通过且去重的商品条码计数。首页不显示总数。不同规格可能有不同条码。条码校验只验证数字格式，无法证明商品名称、包装版本或配料准确。

## 带配料记录

`integration/config.js` 和 `integration/sourced-catalog.js` 保留既有记录。7 条无条码示例和 1 条校验不通过的旧记录不计入带配料记录，也不参与条码命中。新增的 `integration/foods-off.js` 含 1,164 条记录。合计 1,379 个条码。未以不同条码的同品牌商品补配料。

新增数据来自 [Open Food Facts 贡献者](https://world.openfoodfacts.org/data) 的[公开数据集](https://huggingface.co/datasets/openfoodfacts/product-database)和产品接口，优先选择含中文的记录，另外收录部分国际食品。按条码去重，过滤无名、配料缺失、明显无效的文本及异常营养值。少数商品按相同条码采用下方中文索引的名称。商品页可按条码追溯原始记录。

数组字段依次为条码、名称、品牌、规格、类别、配料原文、可选营养字段、可选正面图片地址。营养字段取自来源的每百单位记录，钠转换为 mg，能量为 kJ。饮品包装可能以毫升计，需核对实物单位。照片需要网络或已缓存的资源。Open Food Facts 数据库部分适用 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)，单项内容和图片使用条件见[来源说明](https://world.openfoodfacts.org/terms-of-use)。图片归相应贡献者，按 CC BY-SA 标示。

## 中文名称索引

`integration/cn-barcodes.js` 含独立的 90,436 条条码与名称对应关系，来源为 [EricLiuCN/barcode](https://github.com/EricLiuCN/barcode) 的 barcodes.csv 和 Open Food Facts 中的中文名称。按食品关键词筛选，移除冲突、校验无效和已收录的条码。历史记录可能有误、过期或混入非食品，仅用来提示核对商品。此索引不提供配料或营养结论，不计入带配料记录。当前用于本地演示，对外分发前需核实各来源授权。

## 常见超市食品补充

补充乐事、可比克、奥利奥、卫龙、旺旺、康师傅、东方树叶等常见包装。商品名称和条码参考[中国邮政畅销商品目录](https://www.chinapost.com.cn/res/ChinaPostJT/2412/43d9812f45ab2d08cfaa365c67405525.pdf)、[东旺数贸产品页](https://dw28.market/zh/export-products/lays-classic-70g/)及[飞和食品乐事目录](https://www.ehanice.com/eshop/classMM.asp?anid=71&lx=small&nid=690)。配料来自同条码的 Open Food Facts 记录。未取得可靠配料的规格可扫码识别名称，再拍照补录。

## 现场演示

在演示设备上预先打开首页，等待离线资源缓存完成。首页「扫条形码」可使用摄像头、图片或手输编号。命中本地配料库时可离线打开详情。只有品名或未收录时可选择联网查询 Open Food Facts，或对照包装拍摄、输入配料并确认保存。用同一浏览器和账号再次扫码可打开补录记录。联网查询和在线 AI 需要网络。不同包装以实物标签为准。
