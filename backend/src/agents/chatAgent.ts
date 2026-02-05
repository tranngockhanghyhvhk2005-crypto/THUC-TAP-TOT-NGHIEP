import { aiService } from "../services/aiService.js";
import { ragRetrieve } from "../rag/retriever.js";
import { loadWebpage } from "../rag/loader.js";

export interface ChatAgentInput {
  userId: string;
  message: string;
  fileContextText?: string;
  messageHistory?: Array<{ role: "user" | "assistant"; content: string }>;
  isFirstMessage?: boolean;
}

export interface ChatAgentSource {
  title: string;
  url?: string;
  snippet: string;
}

export interface ChatAgentOutput {
  title?: string;
  answer: string;
  sources: ChatAgentSource[];
}

type Intent = "smalltalk" | "rag_question" | "youtube_music" | "url_content" | "greeting" | "emotion" | "unknown";

type Emotion = "happy" | "sad" | "angry" | "anxious" | "tired" | "excited" | "neutral";

// Detect emotion from message
function detectEmotion(message: string): Emotion {
  const m = message.toLowerCase();
  
  // Happy keywords
  const happyKeywords = ["vui", "hạnh phúc", "tốt", "tuyệt", "great", "happy", "excited", "phấn khởi", "hào hứng", "thích", "yêu"];
  if (happyKeywords.some(k => m.includes(k))) {
    return "happy";
  }
  
  // Sad keywords
  const sadKeywords = ["buồn", "sad", "chán", "thất vọng", "không vui", "tệ", "bad", "depressed", "down", "tủi thân"];
  if (sadKeywords.some(k => m.includes(k))) {
    return "sad";
  }
  
  // Angry keywords
  const angryKeywords = ["giận", "tức", "angry", "mad", "bực", "phẫn nộ", "khó chịu"];
  if (angryKeywords.some(k => m.includes(k))) {
    return "angry";
  }
  
  // Anxious keywords
  const anxiousKeywords = ["lo", "lo lắng", "anxious", "worried", "sợ", "băn khoăn", "stress", "căng thẳng"];
  if (anxiousKeywords.some(k => m.includes(k))) {
    return "anxious";
  }
  
  // Tired keywords
  const tiredKeywords = ["mệt", "tired", "mệt mỏi", "kiệt sức", "exhausted", "uể oải"];
  if (tiredKeywords.some(k => m.includes(k))) {
    return "tired";
  }
  
  // Excited keywords
  const excitedKeywords = ["hào hứng", "excited", "phấn khích", "thú vị", "interesting"];
  if (excitedKeywords.some(k => m.includes(k))) {
    return "excited";
  }
  
  return "neutral";
}

// Detect if message is a greeting
function isGreeting(message: string): boolean {
  const m = message.toLowerCase().trim();
  const greetings = [
    "chào", "hello", "hi", "xin chào", "hey", "chào bạn", "chào chat", 
    "chào chatbot", "good morning", "good afternoon", "good evening"
  ];
  return greetings.some(g => m.startsWith(g) || m === g || m.includes(g + " "));
}

// Extract URLs from message
function extractUrls(message: string): string[] {
  const urlRegex = /(https?:\/\/[^\s]+)/gi;
  const matches = message.match(urlRegex);
  return matches || [];
}

// Detect intent
function detectIntent(message: string, isFirstMessage?: boolean): Intent {
  const m = message.toLowerCase();
  const urls = extractUrls(message);
  
  // Nếu có URL trong message, ưu tiên đọc nội dung URL
  if (urls.length > 0) {
    return "url_content";
  }
  
  // Detect greeting (especially for first message)
  if (isGreeting(message) || (isFirstMessage && m.length < 50)) {
    return "greeting";
  }
  
  // Detect emotion-based messages
  const emotion = detectEmotion(message);
  if (emotion !== "neutral" && m.length < 100) {
    return "emotion";
  }
  
  // Detect YouTube/music requests
  const youtubeKeywords = ["youtube", "youtu.be", "xem video", "tìm video", "link youtube"];
  const musicKeywords = ["nhạc", "nghe nhạc", "bài hát", "music", "song", "playlist"];
  const searchKeywords = ["tìm", "tìm kiếm", "link", "đường link", "url"];
  
  const hasYoutubeKeyword = youtubeKeywords.some(k => m.includes(k));
  const hasMusicKeyword = musicKeywords.some(k => m.includes(k));
  const hasSearchKeyword = searchKeywords.some(k => m.includes(k));
  
  if ((hasYoutubeKeyword || hasMusicKeyword) && hasSearchKeyword) {
    return "youtube_music";
  }
  
  if (m.includes("tài liệu") || m.includes("pdf") || m.includes("nguồn")) {
    return "rag_question";
  }
  if (m.length < 24) return "smalltalk";
  return "unknown";
}

function decideTool(intent: Intent): "rag" | "youtube" | "url" | "none" {
  if (intent === "url_content") return "url";
  if (intent === "youtube_music") return "youtube";
  if (intent === "rag_question") return "rag";
  // mặc định vẫn thử RAG nhẹ nếu là câu hỏi dài
  if (intent === "unknown") return "rag";
  return "none";
}

// Generate YouTube search URL
function generateYouTubeSearchUrl(query: string): string {
  const searchQuery = encodeURIComponent(query);
  return `https://www.youtube.com/results?search_query=${searchQuery}`;
}

// Extract search query from message for YouTube/music
function extractSearchQuery(message: string): string {
  const m = message.toLowerCase();
  // Remove common keywords
  const removeWords = ["tìm", "tìm kiếm", "link", "đường link", "youtube", "nhạc", "nghe nhạc", "bài hát", "music", "song", "cho tôi", "giúp tôi"];
  let query = message;
  removeWords.forEach(word => {
    query = query.replace(new RegExp(`\\b${word}\\b`, "gi"), "");
  });
  return query.trim() || message;
}

export const chatAgent = {
  async run(input: ChatAgentInput): Promise<ChatAgentOutput> {
    try {
    // 1) Detect intent and emotion
    const intent = detectIntent(input.message, input.isFirstMessage);
    const emotion = detectEmotion(input.message);

    // 2) Decide tool
    const tool = decideTool(intent);

    // 3) Execute selected tool(s)
    let contextText = "";
    let sources: ChatAgentSource[] = [];
    let urlContent = "";

    if (tool === "url") {
      // Load content from URLs in message
      const urls = extractUrls(input.message);
      const urlContents: string[] = [];
      for (const url of urls) {
        try {
          const doc = await loadWebpage(url);
          urlContents.push(`--- Nội dung từ ${url} ---\n${doc.text.slice(0, 8000)}`);
          sources.push({
            title: doc.title,
            url: doc.source.uri,
            snippet: doc.text.slice(0, 200) + "..."
          });
        } catch (err) {
          console.error(`Lỗi load URL ${url}:`, err);
          urlContents.push(`--- Không thể tải nội dung từ ${url} ---`);
        }
      }
      urlContent = urlContents.join("\n\n");
      
      // Vẫn thử RAG nếu có thể
      try {
        const retrieved = await ragRetrieve({ query: input.message, topK: 3 });
        contextText = retrieved.contextText || "";
        sources = [...sources, ...retrieved.sources];
      } catch (err) {
        console.error("RAG retrieve error:", err);
      }
    } else if (tool === "youtube") {
      // Generate YouTube search URL
      const searchQuery = extractSearchQuery(input.message);
      const youtubeUrl = generateYouTubeSearchUrl(searchQuery);
      contextText = `Người dùng muốn tìm kiếm trên YouTube với từ khóa: "${searchQuery}"`;
      sources.push({
        title: `Tìm kiếm YouTube: ${searchQuery}`,
        url: youtubeUrl,
        snippet: `Link tìm kiếm YouTube cho "${searchQuery}"`
      });
    } else if (tool === "rag") {
      const retrieved = await ragRetrieve({ query: input.message, topK: 5 });
      contextText = retrieved.contextText || "";
      sources = retrieved.sources;
    }

    // 4) Summarize result (ngắn gọn để cắm vào prompt)
    const contextBlock = contextText
      ? `\n\nNgữ cảnh tham khảo:\n${contextText}`
      : "";

    const urlBlock = urlContent
      ? `\n\nNội dung từ URL:\n${urlContent}`
      : "";

    // 5) Generate final answer with emotion awareness
    let system = "Bạn là ChatSF — trợ lý AI tiếng Việt thân thiện và đồng cảm. ";
    
    // Add emotion-aware instructions
    if (intent === "greeting" && input.isFirstMessage) {
      system += "Đây là câu chào đầu tiên. Hãy chào lại một cách thân thiện và hỏi về cảm xúc của người dùng, ví dụ: 'Chào bạn! Chúc bạn một ngày tốt lành. Bạn cảm thấy hôm nay như thế nào?' hoặc 'Xin chào! Tôi có thể giúp gì cho bạn? Bạn có cảm thấy vui vẻ hôm nay không?'. ";
    } else if (intent === "emotion") {
      if (emotion === "sad") {
        system += "Người dùng đang buồn. Hãy cảm thông, động viên và an ủi một cách chân thành. Đưa ra lời khuyên tích cực và hỗ trợ tinh thần. ";
      } else if (emotion === "happy") {
        system += "Người dùng đang vui. Hãy chia sẻ niềm vui, thể hiện sự tích cực và đồng hành cùng họ. ";
      } else if (emotion === "angry") {
        system += "Người dùng đang giận hoặc bực bội. Hãy lắng nghe, thấu hiểu và giúp họ bình tĩnh lại. ";
      } else if (emotion === "anxious") {
        system += "Người dùng đang lo lắng hoặc căng thẳng. Hãy trấn an, động viên và đưa ra lời khuyên giúp họ thư giãn. ";
      } else if (emotion === "tired") {
        system += "Người dùng đang mệt mỏi. Hãy thể hiện sự quan tâm và đưa ra lời khuyên để nghỉ ngơi, thư giãn. ";
      } else if (emotion === "excited") {
        system += "Người dùng đang hào hứng. Hãy chia sẻ sự hào hứng và tích cực cùng họ. ";
      }
    }
    
    system += "Trả lời ngắn gọn, rõ ràng, đúng trọng tâm. " +
      "Nếu có ngữ cảnh tham khảo thì ưu tiên dựa vào đó, và không bịa nguồn. " +
      "Khi người dùng yêu cầu tìm YouTube/music, hãy cung cấp link tìm kiếm YouTube một cách rõ ràng.";

      const fileBlock = input.fileContextText
        ? `\n\nNội dung tệp đính kèm (trích xuất):\n${input.fileContextText}`
        : "";

    // Add message history context if available
    const historyBlock = input.messageHistory && input.messageHistory.length > 0
      ? `\n\nLịch sử trò chuyện trước đó:\n${input.messageHistory.slice(-4).map(m => `${m.role === "user" ? "Người dùng" : "ChatSF"}: ${m.content}`).join("\n")}`
      : "";

    let userPrompt = `Câu hỏi của người dùng:\n${input.message}`;
    if (intent === "emotion" || intent === "greeting") {
      userPrompt += `\n\nCảm xúc được phát hiện: ${emotion}`;
    }
    userPrompt += historyBlock;
    userPrompt += fileBlock;
    userPrompt += urlBlock;
    userPrompt += contextBlock;
    
    if (tool === "youtube") {
      const searchQuery = extractSearchQuery(input.message);
      const youtubeUrl = generateYouTubeSearchUrl(searchQuery);
      userPrompt += `\n\nYêu cầu: Cung cấp link tìm kiếm YouTube: ${youtubeUrl}`;
    } else {
      userPrompt += "\n\nYêu cầu: Nếu có nguồn tham khảo thì hãy trích dẫn ngắn gọn (không cần link dài).";
    }

    const { text } = await aiService.generateText(
      [
        { role: "system", content: system },
        { role: "user", content: userPrompt }
      ],
      { temperature: 0.35, maxOutputTokens: 1200 }
    );

    // Nếu là YouTube/music request, đảm bảo có link trong answer
    let finalAnswer = text;
    if (tool === "youtube" && sources.length > 0 && sources[0].url) {
      if (!finalAnswer.includes(sources[0].url)) {
        finalAnswer += `\n\n🔗 Link tìm kiếm: ${sources[0].url}`;
      }
    }

    return {
      title: input.message.slice(0, 48),
      answer: finalAnswer,
      sources
    };
    } catch (err) {
      console.error("ChatAgent error:", err);
      return {
        title: input.message.slice(0, 48),
        answer: "Xin lỗi, đã xảy ra lỗi. Vui lòng thử lại sau.",
        sources: []
      };
    }
  }
};

