import { checkFee } from './checkFee.mjs'

// 全量复测还要检查门槛两侧。
checkFee(99, 10)
checkFee(101, 0)
