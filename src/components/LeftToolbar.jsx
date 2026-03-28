import { useState } from 'react';

const toolbarItems = [
  { id: 'portfolio', label: 'Portfolio' },
  { id: 'add-property', label: 'Add Property' },
  { id: 'projection', label: 'Projection' },
  { id: 'settings', label: 'Settings' },
];

function LeftToolbar({ onAddProperty, onProjection, onPortfolio, onSettings, activeView }) {
  const [activeItem, setActiveItem] = useState(activeView || 'portfolio');

  const resolvedActiveItem = activeView || activeItem;

  const handleItemClick = (id) => {
    setActiveItem(id);
    if (id === 'add-property' && onAddProperty) {
      onAddProperty();
    }
    if (id === 'projection' && onProjection) {
      onProjection();
    }
    if (id === 'portfolio' && onPortfolio) {
      onPortfolio();
    }
    if (id === 'settings' && onSettings) {
      onSettings();
    }
  };

  return (
    <aside className="left-toolbar" aria-label="Primary">
      <div className="toolbar-top">
        {toolbarItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`toolbar-btn ${resolvedActiveItem === item.id ? 'active' : ''}`}
            onClick={() => handleItemClick(item.id)}
            aria-pressed={resolvedActiveItem === item.id}
          >
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <button
        type="button"
        className="toolbar-add-btn"
        aria-label="Add"
        onClick={() => {
          setActiveItem('add-property');
          if (onAddProperty) {
            onAddProperty();
          }
        }}
      >
        <span className="plus">+</span>
        <span>Add</span>
      </button>
    </aside>
  );
}

export default LeftToolbar;
