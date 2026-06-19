/** 地图节点类型。 */
export enum NodeType {
  Combat = 'combat',
  Elite = 'elite',
  Campfire = 'campfire',
  Shop = 'shop',
  Event = 'event',
  Boss = 'boss',
}

export interface MapNode {
  id: string;
  type: NodeType;
  row: number;
  col: number;
}

export interface MapGraph {
  /** rows[0..7]:活动节点行,每行 2-3 个。 */
  rows: MapNode[][];
  /** row 8 唯一 Boss 节点。 */
  boss: MapNode;
  /** nodeId → 可前往的下一层 nodeId 列表。 */
  edges: Record<string, string[]>;
}

const ROW_COUNT = 8;

/** 生成一张地图:8 行活动节点 + 1 个 Boss。rng 注入便于确定性测试。 */
export function generateMap(rng: () => number = Math.random): MapGraph {
  // 1. 决定每行节点数(2 或 3)
  const rowSizes: number[] = [];
  for (let r = 0; r < ROW_COUNT; r++) {
    rowSizes.push(rng() < 0.5 ? 2 : 3);
  }

  // 2. 生成节点(先全 Combat 占位,稍后分配类型)
  const rows: MapNode[][] = [];
  for (let r = 0; r < ROW_COUNT; r++) {
    const row: MapNode[] = [];
    for (let c = 0; c < rowSizes[r]; c++) {
      // id 临时用占位类型 combat,类型定下后再改 id
      row.push({ id: `combat_${r}_${c}`, type: NodeType.Combat, row: r, col: c });
    }
    rows.push(row);
  }

  // Boss 节点
  const boss: MapNode = {
    id: `boss_${ROW_COUNT}_0`,
    type: NodeType.Boss,
    row: ROW_COUNT,
    col: 0,
  };

  // 3. 生成 edges:|col 差| <= 1;保证下层每个节点至少 1 条入边
  const edges: Record<string, string[]> = {};
  for (let r = 0; r < ROW_COUNT; r++) {
    for (const n of rows[r]) edges[n.id] = [];
  }
  edges[boss.id] = [];

  for (let r = 0; r < ROW_COUNT - 1; r++) {
    const upper = rows[r];
    const lower = rows[r + 1];
    // 先按 col 规则连
    for (const u of upper) {
      for (const l of lower) {
        if (Math.abs(u.col - l.col) <= 1) {
          if (!edges[u.id].includes(l.id)) edges[u.id].push(l.id);
        }
      }
    }
    // 保证 lower 每个节点至少 1 条入边:找到最近的 upper 节点强制连
    for (const l of lower) {
      const hasIncoming = upper.some(u => edges[u.id].includes(l.id));
      if (hasIncoming) continue;
      let nearest = upper[0];
      let bestDist = Math.abs(nearest.col - l.col);
      for (const u of upper) {
        const d = Math.abs(u.col - l.col);
        if (d < bestDist) { bestDist = d; nearest = u; }
      }
      if (!edges[nearest.id].includes(l.id)) edges[nearest.id].push(l.id);
    }
  }
  // row 7 全连 boss
  for (const n of rows[ROW_COUNT - 1]) {
    if (!edges[n.id].includes(boss.id)) edges[n.id].push(boss.id);
  }

  // 4. 分配节点类型(只改非 Boss 行;row0 全 Combat 不变)
  assignTypes(rows, rng);

  // 5. 重新计算 id(类型定下后,确保 id 反映真实类型,仍保证唯一)
  // 注意:edges 用的是旧 id,需同步更新。
  const oldToNew = new Map<string, string>();
  for (const row of rows) {
    for (const n of row) {
      const oldId = n.id;
      const newId = `${n.type}_${n.row}_${n.col}`;
      n.id = newId;
      oldToNew.set(oldId, newId);
    }
  }
  // 重建 edges:直接遍历旧 edges 的 key(都是旧 id),用 oldToNew 映射到新 id。
  // 不依赖"占位类型恒为 combat"的隐式约定——未来改占位类型也不会丢边。
  const newEdges: Record<string, string[]> = {};
  for (const [oldSrc, oldTargets] of Object.entries(edges)) {
    const newSrc = oldSrc === boss.id ? boss.id : oldToNew.get(oldSrc);
    if (!newSrc) continue;
    newEdges[newSrc] = oldTargets
      .map(t => (t === boss.id ? boss.id : oldToNew.get(t) ?? t))
      // 去重
      .filter((v, i, arr) => arr.indexOf(v) === i);
  }

  return { rows, boss, edges: newEdges };
}

/**
 * 为 rows 分配节点类型。row0 全 Combat。row1+ 按权重 + 约束:
 * - Elite/Shop/Event 仅 row>=3。
 * - Campfire 仅 row>=1,且相邻行同 col 位置不重复 Campfire,整图 Campfire 总数有上限。
 */
function assignTypes(rows: MapNode[][], rng: () => number): void {
  let campfireCount = 0;
  const MAX_CAMPFIRES = 3;
  // 记录上一行各 col 是否为 Campfire
  let prevCampfireCols = new Set<number>();

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const curCampfireCols = new Set<number>();
    for (const node of row) {
      node.type = pickType(r, node.col, prevCampfireCols, campfireCount >= MAX_CAMPFIRES, rng);
      if (node.type === NodeType.Campfire) {
        curCampfireCols.add(node.col);
        campfireCount++;
      }
    }
    prevCampfireCols = curCampfireCols;
  }
}

/** 按 row 给出候选类型与权重,落点选择;不满足约束则退到 Combat。 */
function pickType(
  row: number,
  col: number,
  prevCampfireCols: Set<number>,
  campfireFull: boolean,
  rng: () => number,
): NodeType {
  // 候选:[type, weight]
  const candidates: Array<[NodeType, number]> = [];
  candidates.push([NodeType.Combat, row <= 2 ? 6 : 3]);

  // Campfire:row>=1
  if (row >= 1 && !campfireFull && !prevCampfireCols.has(col)) {
    candidates.push([NodeType.Campfire, 2]);
  }

  if (row >= 3) {
    candidates.push([NodeType.Elite, 2]);
    candidates.push([NodeType.Shop, 1]);
    candidates.push([NodeType.Event, 2]);
  }

  const total = candidates.reduce((s, [, w]) => s + w, 0);
  let roll = rng() * total;
  for (const [type, w] of candidates) {
    roll -= w;
    if (roll <= 0) return type;
  }
  return NodeType.Combat;
}

/** 起点:rows[0]。 */
export function startNodes(map: MapGraph): MapNode[] {
  return map.rows[0];
}

/**
 * 当前可前往的下一层节点。
 * - currentId === null:返回起点(rows[0])。
 * - currentId 为已知节点:返回 edges[currentId] 对应节点。
 * - currentId 未知(不在图中):返回空数组(无路可走)。
 */
export function reachableFrom(map: MapGraph, currentId: string | null): MapNode[] {
  if (currentId === null) return startNodes(map);
  const ids = map.edges[currentId] ?? [];
  const result: MapNode[] = [];
  for (const id of ids) {
    const node = findNode(map, id);
    if (node) result.push(node);
  }
  return result;
}

/** 按 id 查节点(含 boss)。 */
export function findNode(map: MapGraph, nodeId: string): MapNode | undefined {
  if (map.boss.id === nodeId) return map.boss;
  for (const row of map.rows) {
    for (const n of row) if (n.id === nodeId) return n;
  }
  return undefined;
}
