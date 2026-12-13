import '@testing-library/jest-dom/vitest';

// jsdom does not implement scrolling; the move list scrolls the active move into view.
Element.prototype.scrollIntoView = () => {};
