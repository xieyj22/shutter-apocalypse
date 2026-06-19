import { describe, it, expect } from 'vitest';
import {
  generateMap,
  startNodes,
  reachableFrom,
  findNode,
  NodeType,
} from '../src/map';
import type { MapGraph, MapNode } from '../src/map';

/** 沿 edges 从给定起点 BFS,返回所有可达节点 id 集合(含 boss 检查)。 */
function bfsReachable(map: MapGraph, start: MapNode): Set<string> {
  const visited = new Set<string>();
  const queue: string[] = [start.id];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const nexts = map.edges[cur] ?? [];
    for (const n of nexts) if (!visited.has(n)) queue.push(n);
  }
  return visited;
}

describe('generateMap', () => {
  it('基础结构:8 行活动节点 + row8 Boss', () => {
    const map = generateMap();
    expect(map.rows.length).toBe(8);
    expect(map.boss.type).toBe(NodeType.Boss);
    expect(map.boss.row).toBe(8);
  });

  it('每个非 Boss 节点至少 1 条出边;row7 全部连向 boss', () => {
    const map = generateMap();
    for (const row of map.rows) {
      for (const node of row) {
        const outs = map.edges[node.id] ?? [];
        expect(outs.length).toBeGreaterThan(0);
      }
    }
    for (const node of map.rows[7]) {
      expect(map.edges[node.id]).toContain(map.boss.id);
    }
  });

  it('全图可达:每个起点 BFS 能到 boss', () => {
    const map = generateMap();
    const starts = startNodes(map);
    expect(starts.length).toBeGreaterThan(0);
    for (const s of starts) {
      const reach = bfsReachable(map, s);
      expect(reach.has(map.boss.id)).toBe(true);
    }
  });

  it('reachableFrom(null) === startNodes(按 id)', () => {
    const map = generateMap();
    const starts = startNodes(map);
    const fromNull = reachableFrom(map, null);
    expect(fromNull.map(n => n.id).sort()).toEqual(starts.map(n => n.id).sort());
  });

  it('reachableFrom(row0 节点) 全在 row1', () => {
    const map = generateMap();
    const start = map.rows[0][0];
    const nexts = reachableFrom(map, start.id);
    expect(nexts.length).toBeGreaterThan(0);
    for (const n of nexts) {
      expect(n.row).toBe(1);
    }
  });

  it('reachableFrom(未知 id) 返回空数组', () => {
    const map = generateMap();
    expect(reachableFrom(map, 'nonexistent_id')).toEqual([]);
  });

  it('无 backward 边:每条边目标 row === 源 row + 1', () => {
    const map = generateMap();
    const allNodes = new Map<string, MapNode>();
    for (const row of map.rows) for (const n of row) allNodes.set(n.id, n);
    allNodes.set(map.boss.id, map.boss);
    for (const row of map.rows) {
      for (const node of row) {
        const src = node;
        for (const targetId of map.edges[node.id] ?? []) {
          const tgt = allNodes.get(targetId);
          expect(tgt).toBeDefined();
          expect(tgt!.row).toBe(src.row + 1);
        }
      }
    }
  });

  it('全图 id 唯一', () => {
    const map = generateMap();
    const ids = new Set<string>();
    let count = 0;
    for (const row of map.rows) for (const n of row) { ids.add(n.id); count++; }
    ids.add(map.boss.id); count++;
    expect(ids.size).toBe(count);
  });

  it('确定性:固定 rng 两次结果结构一致', () => {
    const a = generateMap(() => 0.5);
    const b = generateMap(() => 0.5);
    const shape = (m: MapGraph) => ({
      rowCount: m.rows.length,
      rowSizes: m.rows.map(r => r.length),
      types: m.rows.map(r => r.map(n => n.type)),
      bossType: m.boss.type,
    });
    expect(shape(a)).toEqual(shape(b));
  });

  it('row0 全 Combat;Boss 仅 row8', () => {
    const map = generateMap(() => 0.9);
    for (const n of map.rows[0]) {
      expect(n.type).toBe(NodeType.Combat);
    }
    // Boss 只能是唯一的 boss 节点(row8)
    let bossCount = 0;
    for (const row of map.rows) for (const n of row) {
      if (n.type === NodeType.Boss) bossCount++;
    }
    expect(bossCount).toBe(0); // 活动节点行内不应有 Boss
    expect(map.boss.row).toBe(8);
  });

  it('每行 2-3 个节点', () => {
    for (let i = 0; i < 10; i++) {
      const map = generateMap();
      for (const row of map.rows) {
        expect(row.length).toBeGreaterThanOrEqual(2);
        expect(row.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it('Elite 仅出现在 row>=3;Campfire 仅 row>=1', () => {
    const map = generateMap(() => 0.9);
    for (let r = 0; r < map.rows.length; r++) {
      for (const n of map.rows[r]) {
        if (n.type === NodeType.Elite) expect(r).toBeGreaterThanOrEqual(3);
        if (n.type === NodeType.Campfire) expect(r).toBeGreaterThanOrEqual(1);
        if (n.type === NodeType.Shop) expect(r).toBeGreaterThanOrEqual(3);
        if (n.type === NodeType.Event) expect(r).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('findNode 能找到 boss 和活动节点', () => {
    const map = generateMap();
    expect(findNode(map, map.boss.id)).toBe(map.boss);
    const some = map.rows[2][0];
    expect(findNode(map, some.id)).toBe(some);
    expect(findNode(map, 'not_exist')).toBeUndefined();
  });
});
