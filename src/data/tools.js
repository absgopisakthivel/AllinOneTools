
// Single source of truth.
// status: "coming-soon" | "live"

const tool = (
  id,
  name,
  category,
  icon,
  description,
  status = "coming-soon"
) => ({
  id,
  name,
  category,
  icon,
  description,
  route: `/tools/${id}`,
  status,
});

export const tools = [
  {
    ...tool(
      "merge-pdf",
      "Merge PDF",
      "pdf",
      "Combine",
      "Combine multiple PDF documents into one file."
    ),
    status: "live",
  },

  tool(
    "compress-pdf",
    "Compress PDF",
    "pdf",
    "Minimize2",
    "Reduce PDF file size for easier sharing.",
    "live"
  ),

  tool(
    "grayscale-pdf",
    "Grayscale PDF",
    "pdf",
    "Contrast",
    "Convert color PDF documents into black and white grayscale PDFs.",
    "live"
  ),

  tool(
    "page-number",
    "Add Page Numbers",
    "pdf",
    "Hash",
    "Add customizable page numbers to PDF documents.",
    "live"
  ),

  {
    ...tool(
      "pdf-converter",
      "PDF Converter",
      "pdf",
      "Files",
      "Convert PDF files to different formats."
    ),
    status: "live",
  },

  tool(
    "pdf-splitter",
    "PDF Splitter",
    "pdf",
    "Scissors",
    "Split PDF files into individual pages or extract selected page ranges.",
    "live"
  ),

  tool(
    "compare-pdf",
    "Compare PDF",
    "pdf",
    "FileDiff",
    "Compare two PDF files side by side to highlight added, removed, and modified text.",
    "live"
  ),

  tool(
    "redact-pdf",
    "Redact PDF",
    "pdf",
    "EyeOff",
    "Permanently remove sensitive text, names, emails, and confidential areas from PDFs.",
    "live"
  ),

  tool(
    "image-converter",
    "Image Converter",
    "image",
    "Images",
    "Convert PDF, Word, Excel and image files into JPG, PNG and WEBP formats.",
    "live"
  ),

  tool(
    "edit-pdf",
    "PDF Editor",
    "pdf",
    "FileEdit",
    "Edit PDF documents by adding text, highlights, drawings, and rotating pages.",
    "live"
  ),

  tool(
    "word-counter",
    "Word Counter",
    "text",
    "Type",
    "Count words, characters and sentences."
  ),

  tool(
    "json-formatter",
    "JSON Formatter",
    "developer",
    "Braces",
    "Format, validate, diff, analyze, and generate JSON data.",
    "live"
  ),

  tool(
    "percentage-calculator",
    "Percentage Calculator",
    "calculator",
    "Percent",
    "Calculate percentages quickly and easily.",
    "live"
  ),
];
