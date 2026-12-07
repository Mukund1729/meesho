import { useState } from 'react';

export function VirtualList({ items, rowHeight, height, render }) {
  const [scrollTop, setScrollTop] = useState(0);
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 4);
  const visible = Math.ceil(height / rowHeight) + 10;
  const slice = items.slice(start, start + visible);
  return (
    <div className="overflow-auto" style={{ height }} onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
      <div style={{ height: Math.max(items.length, 1) * rowHeight, position: 'relative' }}>
        {slice.map((item, index) => (
          <div
            key={item.id}
            style={{
              position: 'absolute',
              top: (start + index) * rowHeight,
              height: rowHeight,
              left: 0,
              right: 0,
            }}
          >
            {render(item)}
          </div>
        ))}
      </div>
    </div>
  );
}
