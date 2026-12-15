// Single source of truth. status: "coming-soon" | "live"
const tool = (id, name, category, icon, description) => ({ id, name, category, icon, description, route: `/tools/${id}`, status: "coming-soon" });
export const tools = [
  { ...tool("merge-pdf", "Merge PDF", "pdf", "Combine", "Combine multiple PDF documents into one file."), status: "live" },
  tool("compress-pdf", "Compress PDF", "pdf", "Minimize2", "Reduce PDF file size for easier sharing."),
  tool("image-converter", "Image Converter", "image", "Images", "Convert images between different formats."),
  tool("word-counter", "Word Counter", "text", "Type", "Count words, characters and sentences."),
  tool("json-formatter", "JSON Formatter", "developer", "Braces", "Format and organize JSON data."),
  tool("percentage-calculator", "Percentage Calculator", "calculator", "Percent", "Calculate percentages quickly and easily."),
];
