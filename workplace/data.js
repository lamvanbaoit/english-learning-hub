/*
 * Bộ tự luyện nói tiếng Anh công sở — Jan 2, 2027 · @BaoLV
 * Dữ liệu chuẩn hoá đầy đủ: 6 Framework, Tình huống Phần mềm & Thanh toán,
 * 3 Vai trò (QA/PM/BA), 210 Mẫu câu (10 chủ đề), 170 Cụm từ (60 Collocation,
 * 60 Phrasal Verb, 50 Thành ngữ), và Bộ Prompt Luyện nói với AI.
 */
window.WORKPLACE_DATA = {
  meta: {
    title: "Bộ tự luyện nói tiếng Anh công sở",
    date: "Jan 2, 2027",
    author: "@BaoLV",
    subtitle: "6 Framework · Tình huống Phần mềm & Thanh toán · QA/PM/BA · 210 Mẫu câu · 170 Cụm từ · Prompt AI"
  },

  frameworks: [
    {
      id: "oreo",
      name: "OREO",
      when: "Nêu ý kiến",
      steps: ["Opinion", "Reason", "Example", "Opinion"],
      sequence: "Opinion → Reason → Example → Opinion",
      question: "Do you think we should meet every day?",
      answer: "I think a daily meeting is too much. The main reason is that it breaks our focus. For example, last week I had to stop in the middle of a task three times. So I’d suggest meeting twice a week.",
      breakdown: [
        { label: "Opinion", text: "I think a daily meeting is too much." },
        { label: "Reason", text: "The main reason is that it breaks our focus." },
        { label: "Example", text: "For example, last week I had to stop in the middle of a task three times." },
        { label: "Opinion", text: "So I’d suggest meeting twice a week." }
      ],
      practiceQuestions: [
        "Do you think we should meet every day?",
        "Should we add an idempotency key to this payment API before release?",
        "Do you think working from home makes the team more productive?"
      ]
    },
    {
      id: "main-idea-first",
      name: "Main Idea First",
      when: "Cập nhật, trả lời sếp",
      steps: ["Câu trả lời", "Chi tiết", "Kết luận"],
      sequence: "Câu trả lời → Chi tiết → Kết luận",
      question: "Is the report ready?",
      answer: "Not yet, but it will be ready by Thursday. The data is done and I’m still checking two charts. You’ll have it before Friday’s meeting.",
      breakdown: [
        { label: "Câu trả lời", text: "Not yet, but it will be ready by Thursday." },
        { label: "Chi tiết", text: "The data is done and I’m still checking two charts." },
        { label: "Kết luận", text: "You’ll have it before Friday’s meeting." }
      ],
      practiceQuestions: [
        "Is the report ready?",
        "How is the refund feature going today?",
        "Will we be able to hit this week’s sprint deadline?"
      ]
    },
    {
      id: "explain-simply",
      name: "Explain It Simply",
      when: "Giải thích khái niệm",
      steps: ["Là gì", "Hoạt động ra sao", "Vì sao quan trọng"],
      sequence: "Là gì → Hoạt động ra sao → Vì sao quan trọng",
      question: "What is a backup?",
      answer: "A backup is a second copy of your data. The system saves it automatically every night. It matters because we can recover our work if something breaks.",
      breakdown: [
        { label: "Là gì", text: "A backup is a second copy of your data." },
        { label: "Hoạt động ra sao", text: "The system saves it automatically every night." },
        { label: "Vì sao quan trọng", text: "It matters because we can recover our work if something breaks." }
      ],
      practiceQuestions: [
        "What is a backup?",
        "Can you explain what reconciliation means to a non-technical stakeholder?",
        "What is a payment gateway and why do we need it?"
      ]
    },
    {
      id: "benefits-over-features",
      name: "Benefits Over Features",
      when: "Thuyết phục",
      steps: ["Tính năng", "Lợi ích", "Tác động"],
      sequence: "Tính năng → Lợi ích → Tác động",
      question: "Why should the team adopt this new tool?",
      answer: "The new tool sends automatic reminders. That means nobody has to chase deadlines by hand, so the team saves time and misses fewer tasks.",
      breakdown: [
        { label: "Tính năng", text: "The new tool sends automatic reminders." },
        { label: "Lợi ích", text: "That means nobody has to chase deadlines by hand," },
        { label: "Tác động", text: "so the team saves time and misses fewer tasks." }
      ],
      practiceQuestions: [
        "Why should the team adopt this new tool?",
        "Why is the new in-app refund status tracker worth building?",
        "Why should we automate our regression test suite?"
      ]
    },
    {
      id: "simple-storytelling",
      name: "Simple Storytelling",
      when: "Kể kinh nghiệm, phỏng vấn",
      steps: ["Tình huống", "Thách thức", "Hành động", "Kết quả"],
      sequence: "Tình huống → Thách thức → Hành động → Kết quả",
      question: "Tell me about a time you handled a tight deadline.",
      answer: "Last year, our client moved a deadline up by two weeks. The challenge was that we were short one person. I listed the must-have features and agreed to deliver the rest later. We launched on time and the client was happy.",
      breakdown: [
        { label: "Tình huống", text: "Last year, our client moved a deadline up by two weeks." },
        { label: "Thách thức", text: "The challenge was that we were short one person." },
        { label: "Hành động", text: "I listed the must-have features and agreed to deliver the rest later." },
        { label: "Kết quả", text: "We launched on time and the client was happy." }
      ],
      practiceQuestions: [
        "Tell me about a time you handled a tight deadline.",
        "Tell me about a tough production bug you helped resolve.",
        "Describe a time you had to push back on a stakeholder request."
      ]
    },
    {
      id: "problem-impact-solution",
      name: "Problem – Impact – Solution",
      when: "Báo sự cố",
      steps: ["Vấn đề", "Ảnh hưởng", "Giải pháp"],
      sequence: "Vấn đề → Ảnh hưởng → Giải pháp",
      question: "What’s the urgent issue with the payment page?",
      answer: "The payment page is loading slowly. Some customers are leaving before they pay. I suggest we fix it first and move the design update to next week.",
      breakdown: [
        { label: "Vấn đề", text: "The payment page is loading slowly." },
        { label: "Ảnh hưởng", text: "Some customers are leaving before they pay." },
        { label: "Giải pháp", text: "I suggest we fix it first and move the design update to next week." }
      ],
      practiceQuestions: [
        "What’s the urgent issue with the payment page?",
        "Report the QR payment timeout incident to your manager.",
        "Report a high-severity blocker discovered right before release."
      ]
    }
  ],

  paymentSection: {
    note: "Các câu mẫu dưới đây dành cho công việc phần mềm ở một ví điện tử như Zalopay. Tình huống và số liệu là giả định.",
    scenarios: [
      {
        id: "standup",
        title: "Daily standup",
        frameworkId: "main-idea-first",
        frameworkName: "Main Idea First",
        script: "The refund feature is on track. I finished the API yesterday, and today I’m writing tests. The only blocker is that I’m waiting for access to the sandbox."
      },
      {
        id: "incident",
        title: "Báo sự cố",
        frameworkId: "problem-impact-solution",
        frameworkName: "Problem – Impact – Solution",
        script: "Some QR payments are timing out. Users see a pending status even though money has left their account. We’re checking the callback from the bank, and I’ll share an update in 30 minutes."
      },
      {
        id: "tech-proposal",
        title: "Bảo vệ phương án kỹ thuật",
        frameworkId: "oreo",
        frameworkName: "OREO",
        script: "I think we should add an idempotency key to this API. The reason is that clients may retry a request when the network is slow. For example, one tap on “Pay” could create two charges. So I’d add the key before we release."
      },
      {
        id: "non-tech",
        title: "Giải thích cho người không làm kỹ thuật",
        frameworkId: "explain-simply",
        frameworkName: "Explain It Simply",
        script: "Reconciliation means comparing our transaction records with the bank’s records. The system does it every day and flags any mismatch. It matters because every payment has to be accounted for."
      }
    ],
    vocab: [
      { id: "pay-1", en: "process a payment", vi: "xử lý thanh toán" },
      { id: "pay-2", en: "issue a refund", vi: "hoàn tiền" },
      { id: "pay-3", en: "a failed transaction", vi: "giao dịch thất bại" },
      { id: "pay-4", en: "a duplicate charge", vi: "trừ tiền hai lần" },
      { id: "pay-5", en: "settlement", vi: "quyết toán" },
      { id: "pay-6", en: "reconciliation", vi: "đối soát" },
      { id: "pay-7", en: "fraud detection", vi: "phát hiện gian lận" },
      { id: "pay-8", en: "payment gateway", vi: "cổng thanh toán" },
      { id: "pay-9", en: "deploy to production", vi: "triển khai lên môi trường thật" },
      { id: "pay-10", en: "roll back a release", vi: "quay lại bản trước" },
      { id: "pay-11", en: "monitor the logs", vi: "theo dõi log" },
      { id: "pay-12", en: "handle peak traffic", vi: "chịu tải giờ cao điểm" }
    ]
  },

  roles: [
    {
      id: "swe",
      code: "SWE",
      name: "Software Engineer (Mặc định)",
      myJob: "software engineer at an e-wallet company (payments)",
      examples: [
        { label: "Daily standup (Main Idea First)", text: "The refund feature is on track. I finished the API yesterday, and today I’m writing tests. The only blocker is that I’m waiting for access to the sandbox." },
        { label: "Báo sự cố (Problem – Impact – Solution)", text: "Some QR payments are timing out. Users see a pending status even though money has left their account. We’re checking the callback from the bank, and I’ll share an update in 30 minutes." },
        { label: "Bảo vệ phương án kỹ thuật (OREO)", text: "I think we should add an idempotency key to this API. The reason is that clients may retry a request when the network is slow. For example, one tap on “Pay” could create two charges. So I’d add the key before we release." }
      ],
      phrases: [
        { id: "swe-1", en: "idempotency key", vi: "khóa chống trùng lặp yêu cầu" },
        { id: "pay-9", en: "deploy to production", vi: "triển khai lên môi trường thật" },
        { id: "pay-10", en: "roll back a release", vi: "quay lại bản trước" },
        { id: "pay-11", en: "monitor the logs", vi: "theo dõi log" },
        { id: "pay-12", en: "handle peak traffic", vi: "chịu tải giờ cao điểm" },
        { id: "swe-6", en: "access to the sandbox", vi: "quyền truy cập môi trường thử nghiệm" }
      ]
    },
    {
      id: "qa",
      code: "QA",
      name: "QA Engineer",
      myJob: "QA engineer testing payment features at an e-wallet company",
      examples: [
        { label: "Báo lỗi", text: "I found a bug in the refund flow. If the user taps twice, the app creates two requests. I’ve attached the steps to reproduce it." },
        { label: "Đánh giá rủi ro (OREO)", text: "I don’t think we should release today. Two critical cases are still failing. For example, a cancelled payment still shows as successful. I suggest we release after the retest." },
        { label: "Cập nhật", text: "We’ve run 80 of 100 test cases. Five failed, and one is a blocker." }
      ],
      phrases: [
        { id: "qa-1", en: "steps to reproduce", vi: "các bước tái hiện" },
        { id: "qa-2", en: "expected result", vi: "kết quả mong đợi" },
        { id: "qa-3", en: "actual result", vi: "kết quả thực tế" },
        { id: "qa-4", en: "edge case", vi: "trường hợp biên" },
        { id: "qa-5", en: "regression test", vi: "kiểm thử hồi quy" },
        { id: "qa-6", en: "severity", vi: "mức độ nghiêm trọng" }
      ]
    },
    {
      id: "pm",
      code: "PM",
      name: "Product Manager",
      myJob: "product manager for payment features at an e-wallet company",
      examples: [
        { label: "Ưu tiên (OREO)", text: "I’d put the refund status screen first. Users keep asking where their money is. For example, many support tickets are about pending refunds. So it should go into this sprint." },
        { label: "Từ chối yêu cầu", text: "I see the value, but we can’t fit it into this release. What we can do is plan it for the next one." },
        { label: "Giới thiệu tính năng (Benefits Over Features)", text: "Users can now track a refund in the app. That means less worry for them and fewer tickets for support." }
      ],
      phrases: [
        { id: "pm-1", en: "roadmap", vi: "lộ trình sản phẩm" },
        { id: "pm-2", en: "scope creep", vi: "phình phạm vi" },
        { id: "pm-3", en: "trade-off", vi: "đánh đổi" },
        { id: "pm-4", en: "user retention", vi: "giữ chân người dùng" },
        { id: "pm-5", en: "success metric", vi: "chỉ số thành công" },
        { id: "pm-6", en: "stakeholder buy-in", vi: "sự đồng thuận của các bên" }
      ]
    },
    {
      id: "ba",
      code: "BA",
      name: "Business Analyst",
      myJob: "business analyst writing requirements for an e-wallet company",
      examples: [
        { label: "Làm rõ yêu cầu", text: "When you say “instant refund”, do you mean within seconds or within the same day?" },
        { label: "Trình bày luồng", text: "First, the user sends a refund request. Then the system checks the transaction. If it’s valid, the money goes back to the wallet." },
        { label: "Xác nhận lại", text: "Let me make sure I understand. Merchants can refund part of an order, but only once. Is that right?" }
      ],
      phrases: [
        { id: "ba-1", en: "business rule", vi: "quy tắc nghiệp vụ" },
        { id: "ba-2", en: "use case", vi: "trường hợp sử dụng" },
        { id: "ba-3", en: "acceptance criteria", vi: "tiêu chí nghiệm thu" },
        { id: "ba-4", en: "user flow", vi: "luồng người dùng" },
        { id: "ba-5", en: "gap analysis", vi: "phân tích khoảng cách" },
        { id: "ba-6", en: "sign off on", vi: "phê duyệt" }
      ]
    }
  ],

  templates: [
    {
      id: "t1",
      num: 1,
      title: "Xã giao",
      icon: "☕",
      items: [
        "How’s your day going?",
        "How was your weekend?",
        "Did you do anything fun?",
        "It’s been a while. How have you been?",
        "What are you working on these days?",
        "How’s the project treating you?",
        "Busy week?",
        "Nice to finally meet you.",
        "I’ve heard a lot about you.",
        "Where are you based?",
        "What’s the weather like over there?",
        "Any plans for the holiday?",
        "That sounds like fun.",
        "Oh really? Tell me more.",
        "Same here.",
        "I know the feeling.",
        "Good for you!",
        "Sorry to hear that.",
        "Anyway, shall we get started?",
        "It was great chatting with you.",
        "Have a good one."
      ]
    },
    {
      id: "t2",
      num: 2,
      title: "Nêu ý kiến",
      icon: "💡",
      items: [
        "I think …",
        "In my view, …",
        "From my experience, …",
        "The way I see it, …",
        "I’d say …",
        "My main concern is …",
        "I’m leaning towards …",
        "I strongly believe …",
        "I’m not entirely sure, but …",
        "I agree with you on that.",
        "That’s a good point.",
        "I see where you’re coming from.",
        "I see it a bit differently.",
        "I’m not sure I agree.",
        "Yes, but have we considered …?",
        "Can I add something here?",
        "Building on what you said, …",
        "What if we tried …?",
        "I’d suggest we …",
        "The upside is …",
        "The downside is …"
      ]
    },
    {
      id: "t3",
      num: 3,
      title: "Họp và ra quyết định",
      icon: "🤝",
      items: [
        "Let’s get started.",
        "The goal of today’s meeting is …",
        "First on the agenda is …",
        "Who would like to start?",
        "Can I jump in for a second?",
        "Sorry to interrupt, but …",
        "Let me finish this point first.",
        "What are your thoughts?",
        "Does anyone have concerns?",
        "Let’s stay on topic.",
        "We can take this offline.",
        "Let’s come back to that later.",
        "We’re running short on time.",
        "What are our options?",
        "Which option do you prefer?",
        "Let’s go with …",
        "Are we all on board?",
        "So we’ve agreed to …",
        "Who will take this on?",
        "When can we expect it?",
        "Let’s wrap up."
      ]
    },
    {
      id: "t4",
      num: 4,
      title: "Làm rõ và kiểm tra hiểu",
      icon: "🔎",
      items: [
        "Could you say that again?",
        "Sorry, I didn’t catch that.",
        "Could you speak a bit more slowly?",
        "What do you mean by …?",
        "Could you give me an example?",
        "Could you walk me through it?",
        "Just to clarify, …",
        "So you mean …, right?",
        "Let me make sure I understand.",
        "If I understand correctly, …",
        "Are you saying that …?",
        "Which part should I focus on?",
        "What’s the priority here?",
        "What does success look like?",
        "When do you need it by?",
        "Who is this for?",
        "Is there anything else I should know?",
        "Does that make sense?",
        "Am I explaining this clearly?",
        "Let me put it another way.",
        "Let me check and get back to you."
      ]
    },
    {
      id: "t5",
      num: 5,
      title: "Cập nhật tiến độ",
      icon: "📈",
      items: [
        "Here’s a quick update.",
        "We’re on track.",
        "We’re slightly behind schedule.",
        "We’re ahead of schedule.",
        "I’ve finished …",
        "I’m currently working on …",
        "Next, I’ll …",
        "We’re about halfway through.",
        "The first phase is complete.",
        "I’m waiting for feedback on …",
        "We’re blocked by …",
        "The main risk is …",
        "This might delay the release.",
        "We need a few more days.",
        "The new deadline is …",
        "The delay is due to …",
        "To get back on track, we’ll …",
        "I could use some help with …",
        "No major issues so far.",
        "I’ll keep you posted.",
        "I’ll send an update by …"
      ]
    },
    {
      id: "t6",
      num: 6,
      title: "Giải thích vấn đề",
      icon: "🛠️",
      items: [
        "We’ve run into an issue.",
        "The problem is that …",
        "It started when …",
        "It happens whenever …",
        "It only affects …",
        "As a result, …",
        "The root cause seems to be …",
        "We’re still looking into it.",
        "We’ve narrowed it down to …",
        "I’ve tried …, but it didn’t work.",
        "The quick fix is …",
        "The long-term fix is …",
        "There are two ways to solve this.",
        "The trade-off is …",
        "It’s more complicated than it looks.",
        "In simple terms, …",
        "Think of it like …",
        "What this means for you is …",
        "The good news is …",
        "It’s now resolved.",
        "To prevent this, we’ll …"
      ]
    },
    {
      id: "t7",
      num: 7,
      title: "Theo dõi công việc",
      icon: "📌",
      items: [
        "Just following up on …",
        "Any update on this?",
        "Did you get a chance to look at it?",
        "Just a friendly reminder that …",
        "I wanted to check in about …",
        "Where do we stand on this?",
        "Is there anything blocking you?",
        "Can I help move this forward?",
        "Could you send it by Friday?",
        "When would be a good time?",
        "I’ll follow up next week.",
        "As discussed, …",
        "Here are the action items.",
        "I’m still waiting on …",
        "This is getting urgent.",
        "Can we prioritize this?",
        "Thanks for the quick turnaround.",
        "Got it, thanks.",
        "I’ll take care of it.",
        "Leave it with me.",
        "It’s done."
      ]
    },
    {
      id: "t8",
      num: 8,
      title: "Cuộc trò chuyện khó",
      icon: "⚖️",
      items: [
        "Can we talk about something?",
        "I want to be honest with you.",
        "I’ve noticed that …",
        "I may be wrong, but …",
        "Help me understand what happened.",
        "I understand why you’re frustrated.",
        "I’m sorry for the confusion.",
        "That was my mistake.",
        "Here’s how I’ll fix it.",
        "I’m afraid that won’t be possible.",
        "I can’t commit to that date.",
        "What I can do is …",
        "I have too much on my plate.",
        "Which task should come first?",
        "I’d appreciate it if …",
        "Next time, could you …?",
        "Let’s find a solution together.",
        "I hear you.",
        "Let’s agree on next steps.",
        "Can we revisit this tomorrow?",
        "Thanks for being open with me."
      ]
    },
    {
      id: "t9",
      num: 9,
      title: "Email và chat",
      icon: "✉️",
      items: [
        "I hope you’re doing well.",
        "I’m writing to ask about …",
        "I’m reaching out regarding …",
        "Thanks for your email.",
        "Sorry for the late reply.",
        "Please find attached …",
        "I’ve shared the file with you.",
        "Could you please confirm …?",
        "Please let me know by …",
        "Let me know if you have questions.",
        "Happy to discuss further.",
        "Looping in … for visibility.",
        "For your reference, …",
        "To summarize, …",
        "Quick question:",
        "Do you have five minutes?",
        "Can we jump on a quick call?",
        "I’ll be offline until …",
        "Noted, thanks.",
        "Looking forward to hearing from you.",
        "Best regards,"
      ]
    },
    {
      id: "t10",
      num: 10,
      title: "Trình bày ý tưởng",
      icon: "🎤",
      items: [
        "Today I’d like to talk about …",
        "I’ll cover three points.",
        "Let’s start with …",
        "Here’s the background.",
        "The idea is simple.",
        "What if we could …?",
        "This would help us …",
        "The key benefit is …",
        "For example, …",
        "Let me show you.",
        "As you can see, …",
        "The numbers suggest …",
        "Compared with last month, …",
        "This brings me to …",
        "You might be wondering …",
        "That’s a great question.",
        "I don’t have that figure right now.",
        "I’d recommend …",
        "The next step would be …",
        "To sum up, …",
        "Any questions?"
      ]
    }
  ],

  expressions: {
    collocation: {
      id: "collocation",
      label: "Collocation",
      icon: "🔗",
      groups: [
        {
          name: "Họp",
          items: [
            ["hold a meeting", "tổ chức họp"],
            ["attend a meeting", "dự họp"],
            ["schedule a call", "hẹn cuộc gọi"],
            ["set an agenda", "lập nội dung họp"],
            ["take notes", "ghi chép"],
            ["raise a concern", "nêu lo ngại"],
            ["make a suggestion", "đề xuất"],
            ["share an update", "cập nhật"],
            ["reach an agreement", "đạt thống nhất"],
            ["make a decision", "quyết định"]
          ]
        },
        {
          name: "Dự án",
          items: [
            ["meet a deadline", "kịp hạn"],
            ["miss a deadline", "trễ hạn"],
            ["set a goal", "đặt mục tiêu"],
            ["hit a target", "đạt chỉ tiêu"],
            ["make progress", "tiến triển"],
            ["launch a product", "ra mắt sản phẩm"],
            ["allocate resources", "phân bổ nguồn lực"],
            ["manage expectations", "quản lý kỳ vọng"],
            ["assess the risk", "đánh giá rủi ro"],
            ["deliver results", "mang lại kết quả"]
          ]
        },
        {
          name: "Vấn đề",
          items: [
            ["solve a problem", "giải quyết vấn đề"],
            ["fix a bug", "sửa lỗi"],
            ["identify the cause", "tìm nguyên nhân"],
            ["take action", "hành động"],
            ["find a workaround", "tìm cách tạm"],
            ["cause a delay", "gây chậm trễ"],
            ["run a test", "chạy thử"],
            ["gather information", "thu thập thông tin"],
            ["make a mistake", "mắc lỗi"],
            ["take responsibility", "nhận trách nhiệm"]
          ]
        },
        {
          name: "Làm việc nhóm",
          items: [
            ["give feedback", "góp ý"],
            ["receive feedback", "nhận góp ý"],
            ["lend a hand", "giúp một tay"],
            ["do research", "nghiên cứu"],
            ["pay attention", "chú ý"],
            ["keep track", "theo dõi"],
            ["work overtime", "làm thêm giờ"],
            ["take a break", "nghỉ giải lao"],
            ["build trust", "xây lòng tin"],
            ["play a role", "đóng vai trò"]
          ]
        },
        {
          name: "Khách hàng và kinh doanh",
          items: [
            ["meet a requirement", "đáp ứng yêu cầu"],
            ["handle a complaint", "xử lý khiếu nại"],
            ["place an order", "đặt hàng"],
            ["sign a contract", "ký hợp đồng"],
            ["negotiate a deal", "đàm phán"],
            ["cut costs", "cắt chi phí"],
            ["increase revenue", "tăng doanh thu"],
            ["conduct a survey", "khảo sát"],
            ["offer support", "hỗ trợ"],
            ["maintain quality", "giữ chất lượng"]
          ]
        },
        {
          name: "Email và trình bày",
          items: [
            ["send a reminder", "gửi lời nhắc"],
            ["attach a file", "đính kèm tệp"],
            ["forward an email", "chuyển tiếp email"],
            ["draft a proposal", "soạn đề xuất"],
            ["submit a report", "nộp báo cáo"],
            ["give a presentation", "thuyết trình"],
            ["share your screen", "chia sẻ màn hình"],
            ["highlight a point", "nhấn mạnh một ý"],
            ["answer a question", "trả lời câu hỏi"],
            ["draw a conclusion", "rút ra kết luận"]
          ]
        }
      ]
    },
    phrasal: {
      id: "phrasal",
      label: "Phrasal verb",
      icon: "⚡",
      groups: [
        {
          name: "Công việc",
          items: [
            ["carry out", "thực hiện"],
            ["set up", "thiết lập"],
            ["work on", "đang làm"],
            ["take on", "nhận việc"],
            ["hand over", "bàn giao"],
            ["fill in", "điền"],
            ["fill in for", "làm thay"],
            ["sort out", "giải quyết"],
            ["deal with", "xử lý"],
            ["wrap up", "kết thúc"],
            ["finish off", "làm nốt"],
            ["roll out", "triển khai"],
            ["phase out", "loại dần"],
            ["draw up", "soạn thảo"],
            ["knock off", "tan làm"]
          ]
        },
        {
          name: "Trao đổi",
          items: [
            ["bring up", "nêu ra"],
            ["point out", "chỉ ra"],
            ["go over", "xem lại"],
            ["run through", "lướt qua"],
            ["follow up", "theo dõi tiếp"],
            ["reach out", "liên hệ"],
            ["get back to", "phản hồi lại"],
            ["loop in", "kéo vào trao đổi"],
            ["speak up", "lên tiếng"],
            ["cut in", "chen lời"],
            ["sum up", "tóm lại"],
            ["spell out", "nói rõ"],
            ["get across", "truyền đạt"],
            ["check in", "hỏi tình hình"],
            ["catch up", "cập nhật cho nhau"]
          ]
        },
        {
          name: "Lịch và tiến độ",
          items: [
            ["put off", "hoãn"],
            ["push back", "lùi lịch"],
            ["move up", "đẩy sớm"],
            ["call off", "hủy"],
            ["fall behind", "tụt tiến độ"],
            ["keep up", "theo kịp"],
            ["catch up on", "làm bù"],
            ["speed up", "tăng tốc"],
            ["slow down", "chậm lại"],
            ["hold up", "làm trì trệ"],
            ["run into", "gặp phải"],
            ["run out of", "hết"],
            ["count down", "đếm ngược"],
            ["fit in", "xếp vào lịch"],
            ["pencil in", "hẹn tạm"]
          ]
        },
        {
          name: "Giải quyết và quyết định",
          items: [
            ["figure out", "tìm ra"],
            ["find out", "biết được"],
            ["look into", "điều tra"],
            ["come up with", "nghĩ ra"],
            ["think over", "cân nhắc"],
            ["weigh up", "đắn đo"],
            ["rule out", "loại trừ"],
            ["narrow down", "thu hẹp"],
            ["try out", "thử"],
            ["back up", "sao lưu, ủng hộ"],
            ["break down", "chia nhỏ, hỏng"],
            ["turn down", "từ chối"],
            ["go ahead", "tiến hành"],
            ["follow through", "làm đến cùng"],
            ["iron out", "gỡ vướng mắc"]
          ]
        }
      ]
    },
    idiom: {
      id: "idiom",
      label: "Thành ngữ",
      icon: "🎯",
      groups: [
        {
          name: "Giao tiếp",
          items: [
            ["on the same page", "hiểu giống nhau"],
            ["keep someone in the loop", "cập nhật cho ai"],
            ["touch base", "trao đổi nhanh"],
            ["get to the point", "vào thẳng ý"],
            ["beat around the bush", "nói vòng vo"],
            ["clear the air", "giải tỏa hiểu lầm"],
            ["read between the lines", "hiểu ẩn ý"],
            ["speak your mind", "nói thật suy nghĩ"],
            ["the bottom line", "điểm cốt lõi"],
            ["food for thought", "điều đáng suy ngẫm"]
          ]
        },
        {
          name: "Tiến độ",
          items: [
            ["ahead of the curve", "đi trước"],
            ["behind the scenes", "hậu trường"],
            ["up and running", "đã hoạt động"],
            ["back to square one", "làm lại từ đầu"],
            ["in the pipeline", "sắp triển khai"],
            ["down to the wire", "sát giờ chót"],
            ["a tight schedule", "lịch sít sao"],
            ["call it a day", "nghỉ tay"],
            ["get the ball rolling", "bắt đầu"],
            ["cross the finish line", "về đích"]
          ]
        },
        {
          name: "Khối lượng và nỗ lực",
          items: [
            ["a lot on my plate", "nhiều việc"],
            ["swamped with work", "ngập việc"],
            ["burn the midnight oil", "thức khuya làm"],
            ["pull your weight", "làm tròn phần mình"],
            ["go the extra mile", "làm hơn mong đợi"],
            ["cut corners", "làm ẩu"],
            ["a piece of cake", "dễ ợt"],
            ["an uphill battle", "rất gian nan"],
            ["learn the ropes", "học việc"],
            ["hit the ground running", "bắt nhịp ngay"]
          ]
        },
        {
          name: "Quyết định",
          items: [
            ["think outside the box", "nghĩ khác"],
            ["see the big picture", "nhìn tổng thể"],
            ["play it safe", "chọn an toàn"],
            ["a win-win", "đôi bên có lợi"],
            ["weigh the pros and cons", "cân lợi hại"],
            ["up in the air", "chưa chốt"],
            ["on the fence", "còn lưỡng lự"],
            ["the ball is in your court", "đến lượt bạn"],
            ["a game changer", "bước ngoặt"],
            ["sleep on it", "để mai quyết"]
          ]
        },
        {
          name: "Xã giao và làm việc nhóm",
          items: [
            ["break the ice", "phá băng"],
            ["hit it off", "hợp nhau ngay"],
            ["see eye to eye", "đồng quan điểm"],
            ["a team player", "người giỏi làm việc nhóm"],
            ["lend an ear", "lắng nghe"],
            ["under the weather", "không khỏe"],
            ["once in a blue moon", "hiếm khi"],
            ["long time no see", "lâu rồi không gặp"],
            ["keep in touch", "giữ liên lạc"],
            ["in the same boat", "cùng cảnh ngộ"]
          ]
        }
      ]
    }
  },

  aiCoach: {
    intro: "Mỗi ngày 15 phút: điền prompt, dán vào trợ lý AI có chế độ giọng nói, rồi trả lời thành tiếng.",
    warning: "⚠️ Khi luyện, dùng tình huống giả định. Không dán mã nguồn, dữ liệu khách hàng hay thông tin nội bộ của công ty vào công cụ AI chưa được công ty cho phép.",
    defaultGoal: "cập nhật tiến độ trong họp",
    goalSuggestions: [
      "cập nhật tiến độ trong họp",
      "báo cáo sự cố thanh toán cho sếp",
      "bảo vệ phương án kỹ thuật trong review",
      "giải thích khái niệm kỹ thuật cho người không làm IT",
      "từ chối yêu cầu ngoài phạm vi sprint một cách khéo léo",
      "làm rõ yêu cầu nghiệp vụ với stakeholder",
      "trả lời câu hỏi phỏng vấn bằng câu chuyện thực tế"
    ],
    levels: [
      { value: "pre-intermediate", label: "Pre-Intermediate (A2–B1)" },
      { value: "intermediate", label: "Intermediate (B1)" },
      { value: "upper-intermediate", label: "Upper-Intermediate (B2)" },
      { value: "advanced", label: "Advanced (C1)" }
    ],
    addons: [
      { id: "none", label: "Không thêm (chỉ prompt chính)", text: "" },
      { id: "reflex", label: "Phản xạ", text: "Ask me unexpected follow-up questions, one at a time." },
      { id: "meeting", label: "Họp", text: "Role-play a meeting. You are my manager and you challenge my ideas." },
      { id: "client", label: "Khách hàng", text: "Role-play a client who disagrees with my proposal." },
      { id: "interview", label: "Phỏng vấn", text: "Interview me for a [vị trí] role.", needsRoleInput: true },
      { id: "smalltalk", label: "Xã giao", text: "Make small talk with me as a new colleague." }
    ]
  }
};
