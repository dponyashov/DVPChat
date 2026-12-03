<div id="embedded-chat-box" style="width: 100%; height: 600px;"></div>
<script type="module" src="https://chat-domain.ru"></script>
<script>
  window.EnterpriseChat.mount(document.getElementById('embedded-chat-box'), {
    apiUrl: 'https://chat-domain.ru',
    getAccessToken: async () => {
      // Возвращаем актуальный JWT-токен из основного приложения
      return await yourMainAppAuth.getFreshToken();
    }
  });
</script>
