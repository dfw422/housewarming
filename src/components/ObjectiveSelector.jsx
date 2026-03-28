import { OBJECTIVES } from '../lib/finance';

const objectiveList = [OBJECTIVES.fortress, OBJECTIVES.expansion, OBJECTIVES.harvest];

function ObjectiveSelector({ selectedObjectiveId, open, onChoose, onClose }) {
  const pct = (value) => `${(value * 100).toFixed(0)}%`;

  if (!open) {
    return null;
  }

  return (
    <div className="objective-overlay" role="dialog" aria-modal="true" aria-label="Set your objective">
      <div className="objective-modal">
        <header className="objective-header">
          <h2>Set Your Objective</h2>
          <button type="button" className="objective-close" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="objective-grid">
          {objectiveList.map((objective) => {
            const isActive = selectedObjectiveId === objective.id;
            return (
              <article key={objective.id} className={`objective-card ${isActive ? 'active' : ''}`}>
                <h3>{objective.label}</h3>
                <p>{objective.description}</p>
                <ul>
                  {objective.id === 'expansion' ? (
                    <li>
                      LTV {pct(objective.targets.ltvMin)} to {pct(objective.targets.ltvMax)}
                    </li>
                  ) : (
                    <li>LTV under {pct(objective.targets.ltvMax)}</li>
                  )}
                  <li>DSCR {'> '} {objective.targets.dscrMin}</li>
                  <li>
                    Reserves {objective.targets.runwayMin}
                    {objective.targets.runwayMax ? ` to ${objective.targets.runwayMax}` : '+'} months
                  </li>
                  {objective.id === 'harvest' ? (
                    <>
                      <li>Sell weak assets</li>
                      <li>Pay down debt</li>
                      <li>Increase cash yield</li>
                    </>
                  ) : null}
                </ul>
                <button type="button" onClick={() => onChoose(objective.id)}>
                  {isActive ? 'Selected' : 'Choose'}
                </button>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default ObjectiveSelector;
