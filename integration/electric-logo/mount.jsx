import { createRoot } from 'react-dom/client';
import ElectricLogo from './ElectricLogo.jsx';
import mark from '../../assets/ai-electric-mark.svg';

const motion = {
  idle: { speed: 2.5, flicker: .6 },
  listening: { speed: 3.1, flicker: .8 },
  thinking: { speed: 2.9, flicker: .75 },
  speaking: { speed: 3.4, flicker: .9 },
};

function mount(element, { state = 'idle' } = {}) {
  if (!element) return null;
  const root = createRoot(element);
  const render = () => {
    element.dataset.state = state;
    root.render(
      <ElectricLogo
        src={mark}
        color="#ffffff"
        glowColor="#ffffff"
        bend={0.75}
        strands={5}
        intensity={0.9}
        thickness={1.9}
        crackle={1.3}
        cursorRadius={175}
        scale={0.7}
        arcs={1}
        speed={motion[state].speed}
        flicker={motion[state].flicker}
        interactive
      />
    );
  };
  render();
  return {
    setState(next) {
      if (motion[next] && next !== state) { state = next; render(); }
    },
    destroy() { root.unmount(); },
  };
}

window.NuviaSignalOrb = { mount };
