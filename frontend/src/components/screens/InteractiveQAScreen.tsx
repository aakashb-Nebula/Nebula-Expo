import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Sparkles,
  Bot,
  User,
  ShieldCheck,
  ArrowRight,
  Loader2,
  Volume2,
  HelpCircle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { visitorApi } from '../../services/api';
import { QAMessage } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';

interface InteractiveQAScreenProps {
  sessionId: string;
  companyId: string;
  companyName: string;
  domainId?: string;
  onProceedToLead: () => void;
  onBackToPresentation?: () => void;
}

export const InteractiveQAScreen: React.FC<InteractiveQAScreenProps> = ({
  sessionId,
  companyId,
  companyName,
  domainId,
  onProceedToLead,
  onBackToPresentation,
}) => {
  const [messages, setMessages] = useState<QAMessage[]>([
    {
      sender: 'assistant',
      text: `Hello! I am your Nebula Intelligence Assistant for ${companyName}. You can ask me anything about the opportunities identified, the proposed Enterprise Transformation solutions, or our Upskill workforce training pathways.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      groundingNotice: 'Grounded strictly in verified company data and nebula.html',
    },
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const {
    isListening,
    transcript,
    error: speechError,
    isSupported: isSpeechSupported,
    startListening,
    stopListening,
    resetTranscript,
  } = useSpeechRecognition();

  useEffect(() => {
    voiceService.speak(
      `Welcome to interactive Q&A. Ask any question about your solutions or speak using the microphone.`
    );
    return () => {
      voiceService.stop();
    };
  }, []);

  // Update input text when voice speech recognition emits interim transcript
  useEffect(() => {
    if (transcript) {
      setInputQuery(transcript);
    }
  }, [transcript]);

  // Scroll to bottom on new messages
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSendMessage = async (textToSend?: string) => {
    const question = (textToSend || inputQuery).trim();
    if (!question || isLoading) return;

    if (isListening) {
      stopListening();
    }
    resetTranscript();
    setInputQuery('');

    // Add user message to thread
    const userMsg: QAMessage = {
      sender: 'user',
      text: question,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const resp = await visitorApi.askQuestion(sessionId, companyId, question, domainId);
      const assistantMsg: QAMessage = {
        sender: 'assistant',
        text: resp.answer,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        groundingNotice: resp.is_grounded
          ? 'Evidence-backed from verified sources'
          : 'Refusal/boundary notice: facts outside verified sources are not stated',
        suggestedFollowUps: resp.suggested_follow_ups || [],
      };
      setMessages((prev) => [...prev, assistantMsg]);

      // Narrate answer through Web Speech Synthesis
      voiceService.speak(resp.answer);
    } catch (err) {
      console.error('Q&A error:', err);
      const errMsg: QAMessage = {
        sender: 'assistant',
        text: 'I encountered an issue connecting to the knowledge base. Please try asking again.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleVoiceToggle = () => {
    if (isListening) {
      stopListening();
      if (inputQuery.trim()) {
        handleSendMessage(inputQuery);
      }
    } else {
      startListening();
    }
  };

  const suggestedQuestions = [
    `How does the Enterprise Transformation pathway work for ${companyName}?`,
    `Which Upskill courses are recommended for our engineering workforce?`,
    `What are the estimated implementation phases and governance checks?`,
    `Can you explain the computer vision defect inspection solution?`,
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 py-4 min-h-[calc(100vh-70px)] flex flex-col justify-between">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-nebula-sage/15">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-nebula-teal/30 border border-nebula-teal/50 flex items-center justify-center text-nebula-sage">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <span>Interactive Knowledge Assistant</span>
              <span className="inline-flex items-center gap-1 text-[10px] text-nebula-sage bg-nebula-teal-dark/60 border border-nebula-teal/40 px-2 py-0.5 rounded-full">
                <ShieldCheck className="w-3 h-3" /> Grounded
              </span>
            </h3>
            <span className="text-[11px] text-nebula-coolgrey">
              Tailored for {companyName} · Evidence-backed answers only
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onBackToPresentation && (
            <button
              onClick={onBackToPresentation}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 text-nebula-warmgrey text-xs font-semibold hover:bg-nebula-surface-800 hover:text-white transition-all"
            >
              <span>Back to Presentation</span>
            </button>
          )}

          <button
            onClick={onProceedToLead}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-sage text-white text-xs font-semibold hover:scale-105 active:scale-95 transition-all glow-teal"
          >
            <span>Request a consultation</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Chat Messages Log */}
      <div className="flex-1 my-4 space-y-4 overflow-y-auto max-h-[500px] pr-2">
        {messages.map((msg, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`flex items-start gap-3 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.sender === 'assistant' && (
              <div className="w-8 h-8 rounded-xl bg-nebula-teal/30 border border-nebula-teal/50 flex items-center justify-center text-nebula-sage flex-shrink-0 mt-1">
                <Sparkles className="w-4 h-4" />
              </div>
            )}

            <div
              className={`max-w-xl rounded-2xl p-4 text-xs sm:text-sm leading-relaxed ${
                msg.sender === 'user'
                  ? 'bg-nebula-teal text-white rounded-tr-none'
                  : 'bg-nebula-surface-900 border border-nebula-sage/15 text-nebula-warmgrey rounded-tl-none'
              }`}
            >
              <p className="whitespace-pre-line">{msg.text}</p>

              {msg.groundingNotice && (
                <div className="mt-2.5 pt-2 border-t border-nebula-sage/10 text-[10px] text-nebula-coolgrey flex items-center gap-1.5">
                  <ShieldCheck className="w-3 h-3 text-nebula-sage" />
                  <span>{msg.groundingNotice}</span>
                </div>
              )}

              {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-nebula-sage/10 space-y-1.5">
                  <div className="text-[10px] uppercase font-semibold text-nebula-sage tracking-wider">
                    Follow-up Inquiries:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {msg.suggestedFollowUps.map((prompt, pIdx) => (
                      <button
                        key={pIdx}
                        onClick={() => handleSendMessage(prompt)}
                        className="text-left text-[11px] px-2.5 py-1 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 text-nebula-warmgrey hover:text-white hover:border-nebula-sage/50 transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <span className="block text-[9px] text-nebula-coolgrey text-right mt-1 opacity-70">
                {msg.timestamp}
              </span>
            </div>

            {msg.sender === 'user' && (
              <div className="w-8 h-8 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 flex items-center justify-center text-nebula-warmgrey flex-shrink-0 mt-1">
                <User className="w-4 h-4" />
              </div>
            )}
          </motion.div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-nebula-teal/30 border border-nebula-teal/50 flex items-center justify-center text-nebula-sage animate-pulse">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="p-4 rounded-2xl bg-nebula-surface-900 border border-nebula-sage/15 text-xs text-nebula-sage flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Grounded intelligence engine querying verified knowledge base...</span>
            </div>
          </div>
        )}
        <div ref={chatBottomRef} />
      </div>

      {/* Suggested prompts if thread is fresh */}
      {messages.length === 1 && (
        <div className="mb-3 space-y-1.5">
          <span className="text-[11px] uppercase font-semibold text-nebula-coolgrey tracking-wider">
            Suggested Visitor Questions:
          </span>
          <div className="flex flex-wrap gap-2">
            {suggestedQuestions.map((q, idx) => (
              <button
                key={idx}
                onClick={() => handleSendMessage(q)}
                className="text-xs px-3 py-1.5 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 text-nebula-warmgrey hover:text-white hover:border-nebula-teal/60 hover:bg-nebula-surface-800 transition-all text-left"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input Composer & Voice Mic Button */}
      <div className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl p-2.5 flex items-center gap-2 shadow-xl">
        {/* Voice microphone button */}
        <button
          onClick={handleVoiceToggle}
          className={`p-3 rounded-xl transition-all flex items-center justify-center ${
            isListening
              ? 'bg-nebula-terracotta text-white animate-pulse glow-terracotta'
              : 'bg-nebula-surface-800 text-nebula-sage hover:bg-nebula-surface-700 hover:text-white border border-nebula-sage/15'
          }`}
          title={isListening ? 'Stop listening' : 'Speak via microphone'}
        >
          {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {/* Text Input */}
        <input
          type="text"
          value={inputQuery}
          onChange={(e) => setInputQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSendMessage();
          }}
          placeholder={
            isListening
              ? 'Listening to your voice... Speak now...'
              : 'Ask a question or press the microphone to speak...'
          }
          className="flex-1 px-3 py-2 bg-transparent text-white placeholder-nebula-slate text-xs sm:text-sm focus:outline-none"
        />

        {/* Send Button */}
        <button
          onClick={() => handleSendMessage()}
          disabled={!inputQuery.trim() || isLoading}
          className="p-3 rounded-xl bg-nebula-teal text-white hover:bg-nebula-slate disabled:opacity-40 transition-colors glow-teal"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>

      {speechError && (
        <span className="text-[11px] text-nebula-blush mt-1 pl-2 block">{speechError}</span>
      )}
    </div>
  );
};
