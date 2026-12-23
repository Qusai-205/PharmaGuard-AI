// Build with llama.cpp from the llama-cpp-python 0.3.16 source release.
// cmake -B build -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DGGML_AVX2=ON -DGGML_STATIC=ON -DBUILD_SHARED_LIBS=OFF -DLLAMA_CURL=OFF
// cmake --build build --target llama
// g++ -O2 -static -s -Iinclude -Iggml/include qwen.cpp -Wl,--start-group build/src/libllama.a build/ggml/src/*.a -Wl,--end-group -pthread -o qwen-linux
#include "llama.h"
#include <iostream>
#include <string>
#include <vector>
int main(int argc, char**argv) {
 if(argc!=3)return 1;
 std::string prompt((std::istreambuf_iterator<char>(std::cin)),{});
 auto model=llama_model_load_from_file(argv[1],llama_model_default_params());
 if(!model)return 2;
 auto vocab=llama_model_get_vocab(model);
 std::vector<llama_token> ids(400);
 int count=llama_tokenize(vocab,prompt.data(),prompt.size(),ids.data(),ids.size(),true,true);
 if(count<=0)return 3;
 auto options=llama_context_default_params();
 options.n_ctx=512;options.n_batch=512;options.n_threads=options.n_threads_batch=2;
 auto ctx=llama_init_from_model(model,options);
 if(!ctx)return 4;
 auto sampler=llama_sampler_chain_init(llama_sampler_chain_default_params());
 auto grammar=llama_sampler_init_grammar(vocab,argv[2],"root");
 if(!grammar)return 7;
 llama_sampler_chain_add(sampler,grammar);
 llama_sampler_chain_add(sampler,llama_sampler_init_greedy());
 auto batch=llama_batch_get_one(ids.data(),count);
 llama_token next;
 std::string out;
 for(int i=0;i<180;i++){
   if(llama_decode(ctx,batch))return 5;
   next=llama_sampler_sample(sampler,ctx,-1);
   if(llama_vocab_is_eog(vocab,next)) break;
   char buf[512];
   int n=llama_token_to_piece(vocab,next,buf,sizeof(buf),0,false);
   if(n<0)return 6;
   out.append(buf,n);
   if(out.back()=='.')break;
   batch=llama_batch_get_one(&next,1);
 }
 std::cout<<out<<std::endl;
 llama_sampler_free(sampler);llama_free(ctx);llama_model_free(model);
}
