// A stylesheet imported as a string. A plugin origin serves one file of ours, so the overlay's styles
// travel inside the bundle and are injected when it starts.
declare module '*?inline' {
  const content: string
  export default content
}
